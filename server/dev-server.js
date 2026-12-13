import "./load-env.js";
import { createApp } from "./app.js";

const port = Number(process.env.PORT || 5173);
const app = await createApp();

app.listen(port, "0.0.0.0", () => console.log(`Aqion VoiceAgent AI running at http://localhost:${port}/`));
