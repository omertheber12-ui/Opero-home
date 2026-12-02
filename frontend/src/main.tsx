import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import App from "./App"
import { HouseProvider } from "./vm/HouseProvider.tsx"
import "./styles/tokens.css"
import "./styles/glass.css"
import "./styles/motion.css"
import "./styles/layers.css"

const root = document.getElementById("root")
if (!root) throw new Error("Root element #root not found")

createRoot(root).render(
  <StrictMode>
    <HouseProvider>
      <App />
    </HouseProvider>
  </StrictMode>,
)