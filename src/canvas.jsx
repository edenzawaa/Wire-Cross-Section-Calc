import { onMount, createSignal, createEffect } from "solid-js";

function Canvas (props) {
    const [activeConnection, setActiveConnection] = createSignal(null);
    const [menu, setMenu] = createSignal({visible: false, x: 0, y: 0, nodeId: null})
    const [selectedNodeId, setSelectedNodeId] = createSignal(null);

    const [connectionPrompt, setConnectionPrompt] = createSignal({ visible: false, x: 0, y: 0, fromNodeId: null, fromAnchorId: null, toNodeId: null, toAnchorId: null });

    const [nodeIdCounter, setNodeIdCounter] = createSignal(0);
    const [connectionIdCounter, setConnectionIdCounter] = createSignal(0);
    let lengthInputRef;

    const confirmConnection = (length) => {
        const prompt = connectionPrompt();
        if (prompt.fromNodeId && prompt.toNodeId) {
            const id = `conn_${connectionIdCounter()}`;
            setConnectionIdCounter(connectionIdCounter() + 1);
            props.setConnections([...props.connections(), {
                id,
                fromNodeId: prompt.fromNodeId,
                fromAnchorId: prompt.fromAnchorId,
                toNodeId: prompt.toNodeId,
                toAnchorId: prompt.toAnchorId,
                length: Number(length) || 0
            }]);
        }
        setConnectionPrompt({ visible: false, x: 0, y: 0, fromNodeId: null, fromAnchorId: null, toNodeId: null, toAnchorId: null });
        draw();
    };

    let isPanning = false;
    let draggedNodeId = null;
    let dragOffsetX = 0;
    let dragOffsetY = 0;
    let startX = 0;
    let startY = 0;
    let offsetX = 0;
    let offsetY = 0;
    let scale = 1;

    let canvasRef;
    let height = window.innerHeight;
    let ctx; 
    let width = window.innerWidth;

    const GRID_STEP = 100;

    const getAnchors = (node) => {
        const { x, y } = node;
        const width = 50;
        const height = 50;
        return [
            { x: x, y: y - height / 2, id: 'top' },
            { x: x, y: y + height / 2, id: 'bottom' },
            { x: x - width / 2, y: y, id: 'left' },
            { x: x + width / 2, y: y, id: 'right' }
        ];
    };

    const resize = () => {
        canvasRef.width = window.innerWidth;
        canvasRef.height = window.innerHeight;
        width = canvasRef.width;
        height = canvasRef.height;
        draw();
    }

    function drawAnchors(ctx, shape) {
        const { x, y, width, height } = shape;
        const points = [
            { x: x + width / 2, y: y },           // Top
            { x: x + width / 2, y: y + height },  // Bottom
            { x: x, y: y + height / 2 },          // Left
            { x: x + width, y: y + height / 2 }   // Right
        ];
        ctx.fillStyle = "white"; 
        points.forEach(point => {
            ctx.beginPath();
            ctx.arc(point.x, point.y, 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke(); 
        });
    }

    const draw = () => {
        if (!ctx) return;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0,0, window.innerWidth, window.innerHeight);

        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, width, height);
        
        ctx.save();
        ctx.translate(offsetX,offsetY);
        ctx.scale(scale,scale);

        // Draw Grid
        ctx.fillStyle = '#6495ED';
        const left = -offsetX / scale;
        const top = -offsetY / scale;
        const right = (width - offsetX) / scale;
        const bottom = (height - offsetY) / scale;

        const startX_grid = Math.floor(left / GRID_STEP) * GRID_STEP;
        const endX_grid = Math.ceil(right / GRID_STEP) * GRID_STEP;
        const startY_grid = Math.floor(top / GRID_STEP) * GRID_STEP;
        const endY_grid = Math.ceil(bottom / GRID_STEP) * GRID_STEP;

        for (let x = startX_grid; x <= endX_grid; x += GRID_STEP) {
            for (let y = startY_grid; y <= endY_grid; y += GRID_STEP) {
                ctx.beginPath();
                ctx.arc(x, y, 2 / scale, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // Draw Connections
        ctx.strokeStyle = "#333";
        ctx.lineWidth = 2;
        props.connections().forEach(conn => {
            const startNode = props.nodes().find(n => n.id === conn.fromNodeId);
            const endNode = props.nodes().find(n => n.id === conn.toNodeId);
            if (!startNode || !endNode) return;

            const startAnchor = getAnchors(startNode).find(a => a.id === conn.fromAnchorId);
            const endAnchor = getAnchors(endNode).find(a => a.id === conn.toAnchorId);

            ctx.beginPath();
            ctx.moveTo(startAnchor.x, startAnchor.y);
            ctx.lineTo(endAnchor.x, endAnchor.y);
            ctx.stroke();

            // Draw Labels (Length and Selected Wire)
            if (conn.length !== undefined) {
                const midX = (startAnchor.x + endAnchor.x) / 2;
                const midY = (startAnchor.y + endAnchor.y) / 2;
                const angle = Math.atan2(endAnchor.y - startAnchor.y, endAnchor.x - startAnchor.x);
                
                ctx.save();
                ctx.translate(midX, midY);
                ctx.rotate(angle);
                
                // Keep text upright if wire is upside down
                if (angle > Math.PI / 2 || angle < -Math.PI / 2) {
                    ctx.rotate(Math.PI);
                }

                ctx.font = "bold 12px Arial";
                ctx.textAlign = "center";

                // 1. Draw Selected Wire (Above the line)
                const result = props.results?.find(r => r.connectionId === conn.id);
                if (result && result.selectedWire) {
                    ctx.fillStyle = "#2563eb"; // Blue for the selected wire
                    ctx.textBaseline = "bottom";
                    ctx.fillText(result.selectedWire, 0, -5); 
                }

                // 2. Draw Length (Below the line)
                ctx.fillStyle = "#333";
                ctx.font = "11px Arial";
                ctx.textBaseline = "top";
                ctx.fillText(`${conn.length} km`, 0, 5); 

                ctx.restore();
            }
        });

        // Draw Active Connection Preview
        if (activeConnection()) {
            const startNode = props.nodes().find(n => n.id === activeConnection().fromNodeId);
            if (startNode) {
                const startAnchor = getAnchors(startNode).find(a => a.id === activeConnection().fromAnchorId);
                ctx.strokeStyle = "#aaa";
                ctx.setLineDash([5, 5]);
                ctx.beginPath();
                ctx.moveTo(startAnchor.x, startAnchor.y);
                ctx.lineTo(activeConnection().currentX, activeConnection().currentY);
                ctx.stroke();
                ctx.setLineDash([]);
            }
        }

        // Draw Nodes
        props.nodes().forEach((node) => {
            ctx.beginPath();
            ctx.rect(node.x - 25, node.y - 25, 50, 50);
            ctx.lineWidth = node.properties.isRoot ? 4 : 2;
            ctx.fillStyle = 'white';
            ctx.fill();
            ctx.strokeStyle = node.properties.isRoot ? "#ff4500" : (draggedNodeId === node.id ? "#555" : "#333");
            ctx.stroke();
            
            if (node.properties.isRoot) {
                ctx.fillStyle = "#ff4500";
                ctx.font = "bold 10px Arial";
                ctx.textAlign = "center";
                ctx.fillText("ROOT", node.x, node.y - 40);
            }

            if (node.properties.isPowerInput) {
                ctx.fillStyle = "#4CAF50";
                ctx.font = "bold 10px Arial";
                ctx.textAlign = "end";
                ctx.fillText("[P]", node.x - 10, node.y + 45);
                
                // Placeholder for your custom drawing logic
                ctx.beginPath();
                ctx.arc(node.x, node.y, 5, 0, Math.PI * 2);
                ctx.fill();
            }

            drawAnchors(ctx,{x: node.x - 25, y: node.y - 25, width: 50, height: 50})
        });

        ctx.restore();
    }

    const handleDragOver = (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
    };

    const handleDrop = (e) => {
        e.preventDefault();
        const rect = canvasRef.getBoundingClientRect();
        const screenX = e.clientX - rect.left;
        const screenY = e.clientY - rect.top;

        const worldX = (screenX - offsetX) / scale;
        const worldY = (screenY - offsetY) / scale;

        // Snapping on Drop
        const snappedX = Math.round(worldX / (GRID_STEP / 4)) * (GRID_STEP / 4);
        const snappedY = Math.round(worldY / (GRID_STEP / 4)) * (GRID_STEP / 4);

        const type = e.dataTransfer.getData("nodeType");
        const label = e.dataTransfer.getData("nodeLabel");

        if (type) {
            const id = `node_${nodeIdCounter()}`;
            setNodeIdCounter(nodeIdCounter() + 1);
            props.setNodes([...props.nodes(), { 
                id, 
                x: snappedX, 
                y: snappedY, 
                type, 
                label, 
                properties: { p: 0, q: 0, isRoot: false, isPowerInput: false } 
            }]);
            draw();
        }
    };

    const setRootNode = (id) => {
        console.log(`Setting node ${id} as root`);
        props.setNodes(props.nodes().map(n => ({
            ...n,
            properties: { ...n.properties, isRoot: n.id === id }
        })));
        draw();
    };

    const setPowerInput = (id) => {
        console.log(`Toggling power input state for node ${id}`);
        props.setNodes(props.nodes().map(n => 
            n.id === id 
                ? { ...n, properties: { ...n.properties, isPowerInput: !n.properties.isPowerInput } }
                : n
        ));
        draw();
    };

    const deleteNode = (id) => {
        props.setNodes(props.nodes().filter(n => n.id !== id));
        props.setConnections(props.connections().filter(conn => conn.fromNodeId !== id && conn.toNodeId !== id));
        setMenu({ visible: false, x: 0, y: 0, nodeId: null });
        draw();
    };

    const updateNodeProperty = (id, property, value) => {
        console.log(`Canvas: Updating node ${id} property ${property} to ${value}`);
        props.setNodes(props.nodes().map(n => {
            if (n.id === id) {
                return { 
                    ...n, 
                    properties: { ...n.properties, [property]: value } 
                };
            }
            return n;
        }));
        draw();
    }

    createEffect(() => {
        // Track signals to trigger redraw
        props.nodes();
        props.connections();
        const res = props.results; 
        draw();
    });

    onMount(() => {
        ctx = canvasRef.getContext('2d');
        resize();
        window.addEventListener('resize',resize);
        window.addEventListener('mousedown', () => {
            if (menu().visible) setMenu({ ...menu(), visible: false });
        });

        const handleWheel = (e) => {
            e.preventDefault();
            const zoomSpeed = 0.001;
            const delta = -e.deltaY;
            let newScale = scale + delta * zoomSpeed;
            newScale = Math.min(Math.max(0.5, newScale), 2);
            scale = newScale;
            draw();
        }

        canvasRef.addEventListener('mousedown', (e) => {
            const rect = canvasRef.getBoundingClientRect();
            const mouseX = e.clientX - rect.left;
            const mouseY = e.clientY - rect.top;
            const worldX = (mouseX - offsetX) / scale;
            const worldY = (mouseY - offsetY) / scale;

            const currentNodes = props.nodes();

            // 1. Check for Nodes FIRST (Drag & Select Logic)
            let foundNode = null;
            for (let i = currentNodes.length - 1; i >= 0; i--) {
                const node = currentNodes[i];
                if (worldX >= node.x - 20 && worldX <= node.x + 20 &&
                    worldY >= node.y - 20 && worldY <= node.y + 20) {
                    foundNode = node;
                    break;
                }
            }

            if (foundNode) {
                draggedNodeId = foundNode.id;
                setSelectedNodeId(foundNode.id); // Set persistent selection
                dragOffsetX = worldX - foundNode.x;
                dragOffsetY = worldY - foundNode.y;
                draw();
                return;
            }

            // Clicked empty space: deselect node and menu
            setSelectedNodeId(null);
            if (menu().visible) setMenu({ ...menu(), visible: false });

            
            // 2. Check for Anchors SECOND (Connection Logic)
            for (let i = 0; i < currentNodes.length; i++) {
                const node = currentNodes[i];
                const anchors = getAnchors(node);
                for (const anchor of anchors) {
                    const dist = Math.hypot(worldX - anchor.x, worldY - anchor.y);
                    if (dist < 12) {
                        setActiveConnection({
                            fromNodeId: node.id,
                            fromAnchorId: anchor.id,
                            currentX: worldX,
                            currentY: worldY
                        });
                        return;
                    }
                }
            }

            // 3. Panning Logic
            isPanning = true;
            startX = e.clientX;
            startY = e.clientY;
            draw();
        });

        canvasRef.addEventListener('contextmenu',(e) => {
            e.preventDefault();
            const rect = canvasRef.getBoundingClientRect();
            const worldX = (e.clientX - rect.left - offsetX) / scale;
            const worldY = (e.clientY - rect.top - offsetY) / scale;

            let foundNode = null;
            const currentNodes = props.nodes();
            for(let i = currentNodes.length - 1; i >= 0; i--) {
                const node = currentNodes[i];
                if(worldX >= node.x - 25 && worldX <= node.x + 25 && worldY >= node.y - 25 && worldY <= node.y + 25) {
                    foundNode = node;
                    break;
                }
            }
            
            if(foundNode) {
                setMenu({ visible: true, x: e.clientX, y: e.clientY, nodeId: foundNode.id });
                setSelectedNodeId(foundNode.id); // Also select on right click
            } else {
                setMenu({ visible: false, x: 0, y: 0, nodeId: null });
            }
        })

        window.addEventListener('mousemove', (e) => {
            const rect = canvasRef.getBoundingClientRect();
            const worldX = (e.clientX - rect.left - offsetX) / scale;
            const worldY = (e.clientY - rect.top - offsetY) / scale;

            if (activeConnection()) {
                setActiveConnection({ ...activeConnection(), currentX: worldX, currentY: worldY });
                draw();
                return;
            }

            if (draggedNodeId === null && !isPanning) return;

            if (draggedNodeId !== null) {
                const updatedNodes = [...props.nodes()];
                const nodeIndex = updatedNodes.findIndex(n => n.id === draggedNodeId);
                if (nodeIndex !== -1) {
                    let newX = worldX - dragOffsetX;
                    let newY = worldY - dragOffsetY;
                    newX = Math.round(newX / 25) * 25;
                    newY = Math.round(newY / 25) * 25;
                    updatedNodes[nodeIndex].x = newX;
                    updatedNodes[nodeIndex].y = newY;
                    props.setNodes(updatedNodes);
                }
            } else if (isPanning) {
                offsetX += e.clientX - startX;
                offsetY += e.clientY - startY;
                startX = e.clientX;
                startY = e.clientY;
            }

            draw();
        });

        window.addEventListener('mouseup', (e) => {
            if (activeConnection()) {
                const rect = canvasRef.getBoundingClientRect();
                const worldX = (e.clientX - rect.left - offsetX) / scale;
                const worldY = (e.clientY - rect.top - offsetY) / scale;

                const currentNodes = props.nodes();
                let connectionMade = false;
                for (let i = 0; i < currentNodes.length; i++) {
                    const node = currentNodes[i];
                    if (node.id === activeConnection().fromNodeId) continue;

                    const anchors = getAnchors(node);
                    for (const anchor of anchors) {
                        const dist = Math.hypot(worldX - anchor.x, worldY - anchor.y);
                        if (dist < 15) {
                            setConnectionPrompt({
                                visible: true,
                                x: e.clientX,
                                y: e.clientY,
                                fromNodeId: activeConnection().fromNodeId,
                                fromAnchorId: activeConnection().fromAnchorId,
                                toNodeId: node.id,
                                toAnchorId: anchor.id
                            });
                            setTimeout(() => lengthInputRef?.focus(), 0);
                            connectionMade = true;
                            break;
                        }
                    }
                    if (connectionMade) break;
                }
                setActiveConnection(null);
            }

            draggedNodeId = null;
            isPanning = false;
            draw();
        });
        canvasRef.addEventListener('wheel', handleWheel, { passive: false });
        canvasRef.addEventListener('dragover', handleDragOver);
        canvasRef.addEventListener('drop', handleDrop);
    })

    const getSelectedNode = () => props.nodes().find(n => n.id === selectedNodeId());

    return(
        <>
            <canvas ref={canvasRef} />
            
            {/* Properties Popup (Selected Node UI) */}
            {selectedNodeId() && getSelectedNode() && (
                <div 
                    onMouseDown={(e) => e.stopPropagation()}
                    style={{
                        position: 'absolute',
                        top: `${(getSelectedNode().y * scale) + offsetY - 180}px`,
                        left: `${(getSelectedNode().x * scale) + offsetX}px`,
                        transform: 'translateX(-50%)',
                        background: 'white',
                        padding: '12px',
                        borderRadius: '12px',
                        zIndex: 2000,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                        boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -2px rgba(0,0,0,0.05)',
                        border: '3px solid #000000',
                        width: '500px'
                    }}>
                    <div style={{ fontWeight: '600', color: '#111827', fontSize: '14px', borderBottom: '1px solid #f3f4f6', paddingBottom: '4px' }}>
                        {getSelectedNode().label}
                    </div>
                    
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                        <label style={{ fontSize: '11px', color: '#6b7280', fontWeight: '500' }}>ACTIVE POWER [P] (KW)</label>
                        <input 
                            type="number"
                            step="any"
                            value={getSelectedNode().properties.p}
                            onInput={(e) => updateNodeProperty(getSelectedNode().id, 'p', Number(e.target.value))}
                            style={{ 
                                width: '100%', 
                                padding: '6px', 
                                border: '1px solid #d1d5db', 
                                borderRadius: '6px',
                                fontSize: '13px',
                                outline: 'none',
                            }}
                        />
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                        <label style={{ fontSize: '11px', color: '#6b7280', fontWeight: '500' }}>REACTIVE POWER [Q] (KVAR)</label>
                        <input 
                            type="number"
                            step="any"
                            value={getSelectedNode().properties.q}
                            onInput={(e) => updateNodeProperty(getSelectedNode().id, 'q', Number(e.target.value))}
                            style={{ 
                                width: '100%', 
                                padding: '6px', 
                                border: '1px solid #d1d5db', 
                                borderRadius: '6px',
                                fontSize: '13px',
                                outline: 'none'
                            }}
                        />
                    </div>

                    <div style={{ fontSize: '11px', color: '#9ca3af' }}>ID: {getSelectedNode().id}</div>
                </div>
            )}

            {menu().visible && (
                <div 
                    onMouseDown={(e) => e.stopPropagation()}
                    style={{
                        position: 'absolute', 
                        top: `${menu().y}px`, 
                        left: `${menu().x}px`, 
                        background: 'white', 
                        borderRadius: '10px',
                        border: '1px solid #ccc', 
                        'box-shadow': '2px 2px 5px rgba(0,0,0,0.2)',
                        'z-index': 1000,
                        'min-width': '140px',
                        padding: '4px'
                    }}
                >
                    <button 
                        onClick={() => setRootNode(menu().nodeId)} 
                        style={{
                            padding: '8px 12px', 
                            cursor: 'pointer', 
                            display: 'block', 
                            width: '100%',
                            border: 'none',
                            background: 'none',
                            'text-align': 'center',
                            color: '#333',
                            "border-radius": '4px',
                            "border-bottom": '1px solid #eee',
                            "margin-bottom": '4px'
                        }}
                        onMouseEnter={(e) => e.target.style.background = '#f0f0f0'}
                        onMouseLeave={(e) => e.target.style.background = 'none'}
                    >
                        Set as Root
                    </button>
                    <button
                        onClick= {() => setPowerInput(menu().nodeId)}
                        style={{
                            padding: '8px 12px', 
                            cursor: 'pointer', 
                            display: 'block', 
                            width: '100%',
                            border: 'none',
                            background: 'none',
                            'text-align': 'center',
                            color: '#333',
                            "border-radius": '4px',
                            "border-bottom": '1px solid #eee',
                            "margin-bottom": '4px'
                        }}
                        onMouseEnter={(e) => e.target.style.background = '#f0f0f0'}
                        onMouseLeave={(e) => e.target.style.background = 'none'}
                    >
                        Set as Power Input
                    </button>
                    <button 
                        onClick={() => deleteNode(menu().nodeId)} 
                        style={{
                            padding: '8px 12px', 
                            cursor: 'pointer', 
                            display: 'block', 
                            width: '100%',
                            border: 'none',
                            background: '#ffefef',
                            'text-align': 'center',
                            color: '#d00',
                            "border-radius": '4px'
                        }}
                        onMouseEnter={(e) => e.target.style.background = '#ffe5e5'}
                        onMouseLeave={(e) => e.target.style.background = '#ffefef'}
                    >
                        Delete Node
                    </button>
                </div>
            )}

            {connectionPrompt().visible && (
                <div 
                    onMouseDown={(e) => e.stopPropagation()}
                    style={{
                        position: 'absolute',
                        top: `${connectionPrompt().y}px`,
                        left: `${connectionPrompt().x}px`,
                        transform: 'translate(-50%, -100%)',
                        background: 'white',
                        padding: '12px',
                        borderRadius: '12px',
                        zIndex: 3000,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                        boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -2px rgba(0,0,0,0.05)',
                        border: '2px solid #333',
                        width: '300px'
                    }}>
                    <div style={{ fontWeight: '600', color: '#111827', fontSize: '14px' }}>Length</div>
                    <input 
                        ref={lengthInputRef}
                        type="number"
                        placeholder="Enter length..."
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') confirmConnection(e.target.value);
                            if (e.key === 'Escape') setConnectionPrompt({ ...connectionPrompt(), visible: false });
                        }}
                        style={{ 
                            width: '100%', 
                            padding: '6px', 
                            border: '1px solid #d1d5db', 
                            borderRadius: '6px',
                            fontSize: '13px',
                            outline: 'none',
                        }}
                    />
                    <div style={{ display: 'flex', gap: '4px' }}>
                        <button 
                            onClick={() => confirmConnection(lengthInputRef.value)}
                            style={{
                                flex: 1,
                                padding: '6px',
                                background: '#333',
                                color: 'white',
                                border: 'none',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                fontSize: '12px'
                            }}
                        >Confirm</button>
                        <button 
                            onClick={() => setConnectionPrompt({ ...connectionPrompt(), visible: false })}
                            style={{
                                flex: 1,
                                padding: '6px',
                                background: '#eee',
                                color: '#333',
                                border: 'none',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                fontSize: '12px'
                            }}
                        >Cancel</button>
                    </div>
                </div>
            )}

            <div >

            </div>
        </>
    )
}

export default Canvas;