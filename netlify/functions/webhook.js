const admin = require("firebase-admin");

let db = null;
try {
  if (!admin.apps.length && process.env.FIREBASE_SERVICE_ACCOUNT) {
    const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
    });
  }
  if (admin.apps.length) {
    db = admin.firestore();
  }
} catch (initErr) {
  console.error("Firebase init warning:", initErr.message);
}

exports.handler = async (event) => {
  const verifyToken = (process.env.META_VERIFY_TOKEN || "tafaalo_verify_2026").trim();

  if (event.httpMethod === "GET") {
    const params = event.queryStringParameters || {};
    const mode = params["hub.mode"];
    const token = params["hub.verify_token"];
    const challenge = params["hub.challenge"];

    if (mode === "subscribe" && token === verifyToken) {
      return {
        statusCode: 200,
        headers: { "Content-Type": "text/plain" },
        body: String(challenge || ""),
      };
    }

    return {
      statusCode: 403,
      body: "Verification failed",
    };
  }

  if (event.httpMethod === "POST") {
    try {
      const payload = JSON.parse(event.body || "{}");

      if (db) {
        await db.collection("webhooks").add({
          receivedAt: new Date().toISOString(),
          payload,
        });
      }

      if (process.env.GEMINI_API_KEY) {
        const promptText = JSON.stringify(payload).slice(0, 2000);
        await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      text: `Analyze this incoming Meta webhook payload concisely in Arabic:\n${promptText}`,
                    },
                  ],
                },
              ],
            }),
          }
        );
      }

      return {
        statusCode: 200,
        body: "EVENT_RECEIVED",
      };
    } catch (err) {
      console.error("Webhook error:", err);
      return {
        statusCode: 500,
        body: "Internal Server Error",
      };
    }
  }

  return {
    statusCode: 405,
    body: "Method Not Allowed",
  };
};
