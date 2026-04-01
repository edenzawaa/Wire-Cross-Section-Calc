import { createSignal } from "solid-js";

function Node (props) {

    const [nodeIdCounter, setNodeIdCounter] = createSignal(0);

    const handleDragStart = (e) => {
        // Store the type or any relevant data to identify what's being dragged
        e.dataTransfer.setData("nodeType", props.type || "default");
        e.dataTransfer.setData("nodeLabel", props.label || "Node");
        e.dataTransfer.effectAllowed = "copy";
    };
    return (
        <div 
            class="sidebar-item" 
            draggable="true" 
            onDragStart={handleDragStart}
            >
            {props.label || "Node"}
        </div>
    )
}
export default Node