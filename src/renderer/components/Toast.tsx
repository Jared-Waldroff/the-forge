/**
 * Toast notification system.
 *
 * Provides a useToast() hook that returns { showToast, toasts, ToastContainer }.
 * Toasts stack in the top-right corner and auto-dismiss after 5 seconds.
 */

import React, { useState, useCallback, useRef, useEffect } from "react";

type ToastType = "info" | "error";

interface Toast {
  id: number;
  message: string;
  type: ToastType;
  fadingOut: boolean;
}

let nextToastId = 1;

const TOAST_DURATION_MS = 5000;
const TOAST_FADE_MS = 300;

/**
 * Hook: returns { showToast, toasts, ToastContainer }.
 * Render <ToastContainer /> once in your app tree.
 */
export function useToast() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(
    new Map(),
  );

  const removeToast = useCallback((id: number) => {
    // Start fade-out
    setToasts((prev) =>
      prev.map((t) => (t.id === id ? { ...t, fadingOut: true } : t)),
    );
    // Remove after fade animation
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, TOAST_FADE_MS);
  }, []);

  const showToast = useCallback(
    (message: string, type: ToastType = "info") => {
      const id = nextToastId++;
      setToasts((prev) => [
        ...prev,
        { id, message, type, fadingOut: false },
      ]);

      // Auto-dismiss
      const timer = setTimeout(() => {
        removeToast(id);
        timersRef.current.delete(id);
      }, TOAST_DURATION_MS);
      timersRef.current.set(id, timer);
    },
    [removeToast],
  );

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      timersRef.current.forEach((timer) => clearTimeout(timer));
    };
  }, []);

  const ToastContainer = useCallback(
    () => (
      <div
        style={{
          position: "fixed",
          top: 48,
          right: 12,
          zIndex: 10000,
          display: "flex",
          flexDirection: "column",
          gap: 6,
          pointerEvents: "none",
        }}
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            style={{
              background: "#1a1a2e",
              border: `1px solid ${toast.type === "error" ? "#aa3333" : "#3355aa"}`,
              borderRadius: 6,
              padding: "8px 14px",
              color: "#c0c0d0",
              fontSize: 12,
              fontFamily: "'SF Mono', 'Fira Code', monospace",
              maxWidth: 320,
              pointerEvents: "auto",
              opacity: toast.fadingOut ? 0 : 1,
              transform: toast.fadingOut
                ? "translateX(20px)"
                : "translateX(0)",
              transition: `opacity ${TOAST_FADE_MS}ms ease, transform ${TOAST_FADE_MS}ms ease`,
              boxShadow: "0 2px 8px rgba(0, 0, 0, 0.4)",
            }}
          >
            {toast.message}
          </div>
        ))}
      </div>
    ),
    [toasts],
  );

  return { showToast, toasts, ToastContainer };
}
