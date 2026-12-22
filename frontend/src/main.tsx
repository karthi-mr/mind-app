import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "@/app/App";
import "@fontsource-variable/plus-jakarta-sans";
import "katex/dist/katex.min.css";
import "./index.css";
import { trackFocusModality } from "@/lib/focusModality";
import { installGlobalErrorHandlers } from "@/lib/globalErrors";
import { setUpPwa } from "@/lib/pwa";

trackFocusModality();
installGlobalErrorHandlers();
setUpPwa();

const root = document.getElementById("root");
if (!root) throw new Error("#root element missing");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
