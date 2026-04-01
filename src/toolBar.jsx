import { createSignal, createMemo, createEffect, For, Show } from "solid-js";
import Node from "./Node.jsx";
import "./App.css"; 

function ToolBar(props) {
    const [isOpen, setIsOpen] = createSignal(true);
    const [activeTab, setActiveTab] = createSignal("components");
    const [wireData, setWireData] = createSignal([]);
    const [data, setData] = createSignal({
        matType: "",
        matInsulation: "",
        TMax: "",
        voltage: "",
        voltageLoss: "",
        method: "Economic current density"
    });

    createEffect(async () => {
        try {
            const response = await fetch('/src/data.csv');
            const text = await response.text();
            const rows = text.split('\n').slice(1);
            const parsed = rows.filter(r => r.trim()).map(row => {
                const [wire_code, F, Icp, ro, xo] = row.split(',');
                return { 
                    wire_code, 
                    F: Number(F), 
                    Icp: Number(Icp), 
                    ro: Number(ro), 
                    xo: Number(xo) 
                };
            });
            setWireData(parsed);
            console.log("Calculations: Loaded wire data from CSV.");
        } catch (e) {
            console.error("Calculations: Failed to load data.csv", e);
        }
    });

    const mainMethods = ["Economic current density", "Permissible voltage loss"]
    const rootNetworkNodes = createMemo(() => {
        const nodes = props.nodes();
        const conns = props.connections();

        // Find the node that is actually providing power
        const powerSourceNode = nodes.find(n => n.properties?.isPowerInput);
        if (!powerSourceNode) {
            console.log("Calculations: No power input node found.");
            return [];
        }

        const visited = new Set();
        const queue = [powerSourceNode.id];
        visited.add(powerSourceNode.id);

        while (queue.length > 0) {
            const currentId = queue.shift();

            conns.forEach(c => {
                let neighborId = null;
                if (c.fromNodeId === currentId) neighborId = c.toNodeId;
                else if (c.toNodeId === currentId) neighborId = c.fromNodeId;

                if (neighborId && !visited.has(neighborId)) {
                    visited.add(neighborId);
                    queue.push(neighborId);
                }
            });
        }

        const network = nodes.filter(n => visited.has(n.id));
        return network;
    });

    const orientedConnections = createMemo(() => {
        const nodes = props.nodes();
        const conns = props.connections();
        const powerSourceNode = nodes.find(n => n.properties?.isPowerInput);
        if (!powerSourceNode) return [];

        // 1. Calculate shortest distance (hops) from power source to all nodes
        const distances = {}; 
        const queue = [powerSourceNode.id];
        distances[powerSourceNode.id] = 0;

        while (queue.length > 0) {
            const currentId = queue.shift();
            const d = distances[currentId];

            conns.forEach(c => {
                let neighborId = null;
                if (c.fromNodeId === currentId) neighborId = c.toNodeId;
                else if (c.toNodeId === currentId) neighborId = c.fromNodeId;

                if (neighborId && distances[neighborId] === undefined) {
                    distances[neighborId] = d + 1;
                    queue.push(neighborId);
                }
            });
        }

        // 2. Orient EVERY connection based on distance
        return conns.map(c => {
            const dFrom = distances[c.fromNodeId];
            const dTo = distances[c.toNodeId];

            // If one side is unreachable, it's a dead wire
            if (dFrom === undefined || dTo === undefined) return null;

            // Flow goes from closer to root (lower distance) to further (higher distance)
            if (dFrom < dTo) {
                return { ...c, fromId: c.fromNodeId, toId: c.toNodeId };
            } else if (dTo < dFrom) {
                return { ...c, fromId: c.toNodeId, toId: c.fromNodeId };
            } else {
                // Same distance (e.g. base of a triangle), use ID to keep it consistent
                return c.fromNodeId < c.toNodeId 
                    ? { ...c, fromId: c.fromNodeId, toId: c.toNodeId }
                    : { ...c, fromId: c.toNodeId, toId: c.fromNodeId };
            }
        }).filter(Boolean);
    });

    const totalActivePower = createMemo(() => {
        return rootNetworkNodes().reduce((sum, n) => sum + (Number(n.properties?.p) || 0), 0);
    });

    const totalReactivePower = createMemo(() => {
        return rootNetworkNodes().reduce((sum, n) => sum + (Number(n.properties?.q) || 0), 0);
    });

    const totalApparentPower = createMemo(() => {
        const p = totalActivePower();
        const q = totalReactivePower();
        return Math.sqrt(p * p + q * q);
    });

    const availableNodes = [
        { type: "Node", label: "Node" },
    ];


    const startCal = () => {
        const method = data().method;
        const voltageKV = data().voltage;
        const Tmax = data().TMax;
        const MatType = data().matType;
        const Insulation = data().matInsulation;
        const limitLoss = data().voltageLoss;

        // Basic Validation
        if (!MatType || !voltageKV) {
            console.error("Calculations: Missing Material Type or Voltage.");
            return;
        }

        if (method === "Economic current density" && (!Insulation || !Tmax)) {
            console.error("Calculations: Missing Insulation or Tmax for Economic method.");
            return;
        }

        if (method === "Permissible voltage loss" && !limitLoss) {
            console.error("Calculations: Missing Permissible Voltage Loss value.");
            return;
        }

        const gamma = MatType === "Al" ? 32 : 53; // Conductivity

        // Jeco Lookup Table
        const lookupTable = {
            "Bare": [
                { min: 1000, max: 3000, Al: 1.3, Co: 2.5 },
                { min: 3000, max: 5000, Al: 1.1, Co: 2.1 },
                { min: 5000, max: Infinity, Al: 1.0, Co: 1.8 }
            ],
            "ThinlyInsulated": [
                { min: 1000, max: 3000, Al: 1.3, Co: 2.5 },
                { min: 3000, max: 5000, Al: 1.1, Co: 2.1 },
                { min: 5000, max: Infinity, Al: 1.0, Co: 1.8 }
            ],
            "HeavilyInsulated": [
                { min: 1000, max: 3000, Al: 1.3, Co: 2.5 },
                { min: 3000, max: 5000, Al: 1.1, Co: 2.1 },
                { min: 5000, max: Infinity, Al: 1.0, Co: 1.8 }
            ]
        };

        let Jeco = null;
        if (method === "Economic current density") {
            const insulationTable = lookupTable[Insulation];
            const row = insulationTable?.find(r => Tmax >= r.min && Tmax < r.max);
            if (!row) {
                console.error("Calculations: No lookup row found for current parameters.");
                return;
            }
            Jeco = row[MatType];
        }

        // Helper to get all nodes downstream of a specific node
        const getDownstreamNodes = (startNodeId, currentOrientedConns) => {
            const downstream = [];
            const queue = [startNodeId];
            while (queue.length > 0) {
                const currentId = queue.shift();
                const children = currentOrientedConns.filter(c => c.fromId === currentId);
                children.forEach(c => {
                    downstream.push(c.toId);
                    queue.push(c.toId);
                });
            }
            return downstream;
        };

        const currentNodes = props.nodes();
        const flowConns = orientedConnections();
        const availableWires = wireData();

        const results = flowConns.map(conn => {
            // All nodes downstream of this wire's target node (including the target node itself)
            const downstreamIds = [conn.toId, ...getDownstreamNodes(conn.toId, flowConns)];
            const downstreamNodes = currentNodes.filter(n => downstreamIds.includes(n.id));

            // Sum P and Q for all downstream loads
            const sumP = downstreamNodes.reduce((sum, n) => sum + (Number(n.properties?.p) || 0), 0);
            const sumQ = downstreamNodes.reduce((sum, n) => sum + (Number(n.properties?.q) || 0), 0);
            
            // S = sqrt(P^2 + Q^2)
            const S = Math.sqrt(sumP * sumP + sumQ * sumQ);
            
            // I = S_kva / (sqrt(3) * V_kv) -> result is in Amps because (k / k) cancels out
            const currentI = S / (Math.sqrt(3) * voltageKV); 
            
            let reqSection = 0;
            if (method === "Economic current density") {
                reqSection = currentI / Jeco;
            } else {
                // F = (P * L * 100) / (gamma * U^2 * dU%)
                reqSection = (sumP * conn.length * 100) / (gamma * Math.pow(voltageKV, 2) * limitLoss);
            }

            // Filter available wires by material
            const filteredWires = availableWires.filter(w => {
                if (MatType === "Al") return w.wire_code.startsWith("AC");
                if (MatType === "Co") return w.wire_code.startsWith("NYY") || w.wire_code.startsWith("XLPE");
                return false;
            });

            // Find best wire:
            // 1. Section (F) >= reqSection
            // 2. Permissible Current (Icp) > currentI
            const bestWire = filteredWires
                .filter(w => w.F >= reqSection && w.Icp > currentI)
                .sort((a, b) => a.F - b.F)[0]; // Smallest one that fits

            return {
                connectionId: conn.id,
                from: conn.fromId,
                to: conn.toId,
                current: currentI.toFixed(4),
                requiredSection: reqSection.toFixed(4),
                selectedWire: bestWire ? bestWire.wire_code : "None Found",
                icp: bestWire ? bestWire.Icp : "N/A",
                totalS: S.toFixed(2),
                method: method
            };
        });

        console.log(`Calculation Results (${method}):`, results);
        props.onCalculate(results);
    };


    return (
        <div 
            class='toolbar-container' 
            classList={{ 'closed': !isOpen() }}
        >
            <div class="toolbar-content">
                <div style={{ display: 'flex', 'border-bottom': '1px solid #ddd', 'margin-bottom': '15px' }}>
                    <button 
                        onClick={() => setActiveTab("components")}
                        style={{
                            flex: 1,
                            padding: '10px',
                            border: 'none',
                            background: activeTab() === "components" ? "#f0f0f0" : "transparent",
                            'border-bottom': activeTab() === "components" ? "2px solid #333" : "none",
                            cursor: 'pointer',
                            'font-weight': activeTab() === "components" ? "bold" : "normal",
                            color: 'black'
                        }}
                    >
                        Components
                    </button>
                    <button 
                        onClick={() => setActiveTab("calculations")}
                        style={{
                            flex: 1,
                            padding: '10px',
                            border: 'none',
                            background: activeTab() === "calculations" ? "#f0f0f0" : "transparent",
                            'border-bottom': activeTab() === "calculations" ? "2px solid #333" : "none",
                            cursor: 'pointer',
                            'font-weight': activeTab() === "calculations" ? "bold" : "normal",
                            color: 'black'
                        }}
                    >
                        Calculations
                    </button>
                </div>

                {activeTab() === "components" ? (
                    <div class="sidebar-items">
                        {availableNodes.map(node => (
                            <Node type={node.type} label={node.label} />
                        ))}
                    </div>
                ) : (
                    <div style={{ padding: '10px', color: '#333' }}>
                        <div style={{ 'margin-bottom': '20px', 'text-align': 'left' }}>
                            <h4 style={{ margin: '0 0 10px 0', 'border-bottom': '1px solid #eee' }}>Total Summary</h4>
                            <p style={{ margin: '5px 0', "font-size": '14px' }}>Apparent Power [S]: <strong>{totalApparentPower().toFixed(2)}</strong> KVA</p>
                            <p style={{ margin: '5px 0',"font-size": '14px'}}>Active Power [P]: <strong>{totalActivePower().toFixed(2)}</strong> KW</p>
                            <p style={{ margin: '5px 0', "font-size": '14px'}}>Reactive Power [Q]: <strong>{totalReactivePower().toFixed(2)}</strong> KVAR</p>
                        </div>

                        <div class="select-container">
                            <label class="radio-label-main">Calculation Method:</label>
                            <select 
                                class="select-input"
                                value={data().method}
                                onChange={(e) => setData({ ...data(), method: e.currentTarget.value })}
                            >
                                {mainMethods.map(method => (
                                    <option value={method}>{method}</option>
                                ))}
                            </select>

                        </div>
                        
                        <div class="input-row">
                            <div class="input-group">
                                <label class="radio-label-main">Tmax (H/year):</label>
                                <input 
                                    type="number"
                                    step="any"
                                    placeholder="Enter Tmax" 
                                    value={data().TMax || ""} 
                                    onInput={(e) => setData({ ...data(), TMax: Number(e.currentTarget.value) })}
                                    class = "inputType"
                                />
                            </div>
                            <div class="input-group">
                                <label class="radio-label-main">Voltage (KV):</label>
                                <input 
                                    type="number"
                                    step="any"
                                    placeholder="Enter Voltage" 
                                    value={data().voltage || ""} 
                                    onInput={(e) => setData({ ...data(), voltage: Number(e.currentTarget.value) })}
                                    class = "inputType"
                                />
                            </div>
                        </div>
                        <div class="radio-group-container">
                            <label class="radio-label-main">Material Type:</label>
                            <div class="radio-options" style={{ 'flex-direction': 'row', gap: '10px' }}>
                                <label classList={{ 'radio-option': true, 'selected': data().matType === "Al" }}>
                                    <input type="radio" name="matType"
                                        checked={data().matType === "Al"}
                                        onChange={() => setData({ ...data(), matType: "Al" })} />
                                    Al
                                </label>
                                <label classList={{ 'radio-option': true, 'selected': data().matType === "Co" }}>
                                    <input type="radio" name="matType"
                                        checked={data().matType === "Co"}
                                        onChange={() => setData({ ...data(), matType: "Co" })} />
                                    Co
                                </label>
                            </div>
                        </div>
                        <div class="radio-group-container">
                            <label class="radio-label-main">Material Insulation:</label>
                            <div class="radio-options">
                                <label classList={{ 'radio-option': true, 'selected': data().matInsulation === "Bare" }}>
                                    <input type="radio" name="matInsulation"
                                        checked={data().matInsulation === "Bare"}
                                        onChange={() => setData({ ...data(), matInsulation: "Bare" })} />
                                    Bare
                                </label>
                                <label classList={{ 'radio-option': true, 'selected': data().matInsulation === "ThinlyInsulated" }}>
                                    <input type="radio" name="matInsulation"
                                        checked={data().matInsulation === "ThinlyInsulated"}
                                        onChange={() => setData({ ...data(), matInsulation: "ThinlyInsulated" })} />
                                    Thinly Insulated
                                </label>
                                <label classList={{ 'radio-option': true, 'selected': data().matInsulation === "HeavilyInsulated" }}>
                                    <input type="radio" name="matInsulation"
                                        checked={data().matInsulation === "HeavilyInsulated"}
                                        onChange={() => setData({ ...data(), matInsulation: "HeavilyInsulated" })} />
                                    Heavily Insulated
                                </label>
                            </div>
                        </div>
                        <Show   when={data().method == 'Permissible voltage loss'}>
                            <div class="input-group">
                                <label class="radio-label-main">Permissible voltage loss (%):</label>
                                <input 
                                    type="number"
                                    step="any"
                                    placeholder="Enter % loss" 
                                    value={data().voltageLoss || ""} 
                                    onInput={(e) => setData({ ...data(), voltageLoss: Number(e.currentTarget.value) })}
                                    class = "inputType"
                                />
                            </div>
                        </Show>
                        <div class="start-btn-container">
                                <button class="start-calculation-btn" onClick={() => {startCal()}}>Start Calculation</button>
                        </div>
                    </div>
                    
                )}
            </div>
            
            <div class='btn-container'>
                <button 
                    class='expand-btn' 
                    onClick={() => setIsOpen(!isOpen())}
                >
                    <svg 
                        style={{ 
                            transform: isOpen() ? "rotate(0deg)" : "rotate(180deg)",
                            transition: "transform 0.3s ease"
                        }}
                        xmlns="http://www.w3.org/2000/svg" 
                        viewBox="0 0 640 640"
                    >
                        <path d="M471.1 297.4C483.6 309.9 483.6 330.2 471.1 342.7L279.1 534.7C266.6 547.2 246.3 547.2 233.8 534.7C221.3 522.2 221.3 501.9 233.8 489.4L403.2 320L233.9 150.6C221.4 138.1 221.4 117.8 233.9 105.3C246.4 92.8 266.7 92.8 279.2 105.3L471.2 297.3z"/>
                    </svg>
                </button>
            </div>
        </div>
    );
}

export default ToolBar;
