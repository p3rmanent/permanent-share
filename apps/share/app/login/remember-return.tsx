"use client";

import { useEffect } from "react";
import { rememberReturn } from "@/lib/return-path";

export function RememberReturn({ path }: { path: string }) {
	useEffect(() => rememberReturn(path), [path]);
	return null;
}
