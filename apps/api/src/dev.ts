import { app } from "./server.js";

const port = Number(process.env.GUILDMANAGER_API_PORT ?? 5056);
app.listen(port, () => {
  console.log(`guildmanager-api running on http://localhost:${port}`);
});
