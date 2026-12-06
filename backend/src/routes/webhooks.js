import { Router } from "express";
import { verifyPaystackSignature, handleChargeSuccess } from "../services/payments.js";
import { logger } from "../utils/logger.js";

const router = Router();

router.post(
  "/paystack",
  (req, res) => {
    const signature = req.get("x-paystack-signature") || "";
    if (!verifyPaystackSignature(req.body, signature)) {
      logger.warn("Paystack webhook signature rejected");
      return res.status(401).json({ error: "Invalid signature" });
    }

    let event;
    try {
      event = JSON.parse(req.body.toString("utf8"));
    } catch {
      return res.status(400).json({ error: "Invalid payload" });
    }

    res.status(200).json({ received: true });

    if (event?.event === "charge.success") {
      handleChargeSuccess(event).catch((err) => logger.error({ err }, "Charge success handling failed"));
    }
  }
);

export default router;
