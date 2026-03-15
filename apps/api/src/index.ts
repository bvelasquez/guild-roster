import { onRequest } from "firebase-functions/v2/https";
import { app } from "./server.js";

export const guildmanagerApi = onRequest(
  { region: "us-central1", cors: true, invoker: "public" },
  app
);
