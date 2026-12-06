// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import { readonly, ref, type DeepReadonly } from "vue";

export type LogLevel = "info" | "success" | "error" | "warning";

export type LogDetails = Record<string, unknown>;

export interface LogEntry {
	id: number;
	timestamp: string;
	level: LogLevel;
	message: string;
	details: [string, string][];
}

const MAX_LOGS = 1000;

const logs = ref<LogEntry[]>([]);
let nextId = 0;

export function errorText(error: unknown): string {
	if (error instanceof Error) return error.message;
	if (typeof error === "string") return error;
	try {
		return JSON.stringify(error) ?? String(error);
	} catch {
		return String(error);
	}
}

function formatValue(value: unknown): string {
	if (value === undefined || value === null || value === "") return "";
	if (typeof value === "boolean") return value ? "Yes" : "No";
	if (value instanceof Error) return value.message;
	if (value instanceof Date) return value.toLocaleString();
	if (Array.isArray(value)) return value.map(formatValue).filter(Boolean).join(", ");
	if (typeof value === "object") return errorText(value);
	return String(value);
}

function formatDetails(details?: LogDetails): [string, string][] {
	if (!details) return [];
	return Object.entries(details)
		.map(([key, value]): [string, string] => [key, formatValue(value)])
		.filter(([, value]) => value !== "");
}

export function formatLogEntry(entry: DeepReadonly<LogEntry>): string {
	const head = `${entry.timestamp}  ${entry.level.toUpperCase().padEnd(7)}  ${entry.message}`;
	const indent = " ".repeat(entry.timestamp.length + 11);
	return [head, ...entry.details.map(([key, value]) => `${indent}${key}: ${value}`)].join("\n");
}

export function useLogger() {
	function logMessage(message: string, level: LogLevel = "info", details?: LogDetails): void {
		const entry: LogEntry = {
			id: nextId++,
			timestamp: new Date().toLocaleTimeString(),
			level,
			message,
			details: formatDetails(details),
		};
		logs.value.push(entry);
		if (logs.value.length > MAX_LOGS) logs.value.splice(0, logs.value.length - MAX_LOGS);

		const print = level === "error" ? console.error : level === "warning" ? console.warn : console.log;
		print(formatLogEntry(entry));
	}

	function clearLogs() {
		logs.value = [];
	}

	return {
		logs: readonly(logs),
		logMessage,
		clearLogs,
	};
}
