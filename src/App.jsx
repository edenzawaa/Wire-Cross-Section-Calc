import { createSignal } from 'solid-js'
import './App.css'
import Canvas from './canvas.jsx'
import ToolBar from './toolBar.jsx'

function App() {
  const [nodes, setNodes] = createSignal([]);
  const [connections, setConnections] = createSignal([]);
  const [calculationResults, setCalculationResults] = createSignal([]);
  
  // Clear results when network structure changes
  const updateNodes = (val) => {
    setNodes(val);
    setCalculationResults([]);
  }

  const updateConnections = (val) => {
    setConnections(val);
    setCalculationResults([]);
  }

  return (
    <>
    <ToolBar 
      nodes={nodes} 
      connections={connections} 
      onCalculate={setCalculationResults} 
    />
    <Canvas 
      nodes={nodes} 
      setNodes={updateNodes} 
      connections={connections} 
      setConnections={updateConnections} 
      results={calculationResults()}
    />
    </>
  )
}

export default App
