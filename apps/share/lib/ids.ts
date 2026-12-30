import { createHash, randomBytes } from "node:crypto";

const ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";
const VIDEO_ID = /^[0-9abcdefghjkmnpqrstvwxyz]{15}$/;

export const isVideoId = (value: string) => VIDEO_ID.test(value);

export const newVideoId = () =>
	Array.from(randomBytes(15), (byte) => ALPHABET[byte & 31]).join("");

export const newId = () => randomBytes(12).toString("hex");

export const newToken = () => randomBytes(32).toString("base64url");

export const hashToken = (token: string) =>
	createHash("sha256").update(token).digest("hex");
