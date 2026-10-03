import { createRoot } from "react-dom/client";
import { registerServiceWorker } from "@/components/install-banner";
import App from "./App";
import "./index.css";

void registerServiceWorker();

createRoot(document.getElementById("root")!).render(<App />);
