import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
import "./player.css";
import "./themes.css";
import "./typography.css";
import "./playlist-ui.css";
import "./track-columns.css";
import "./lyrics.css";
import "./playback-tools.css";
import { applyTheme, readTheme } from "./theme";
import { applyTypography, readTypography } from "./typography";

applyTheme(readTheme());
applyTypography(readTypography());

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
