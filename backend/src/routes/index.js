import { Router } from "express";
import publicRoutes from "./public.js";
import internalRoutes from "./internal.js";
import accountRoutes from "./account.js";
import adminRoutes from "./admin.js";

const api = Router();

api.use(publicRoutes);
api.use(internalRoutes);
api.use(accountRoutes);
api.use("/admin", adminRoutes);

export default api;
