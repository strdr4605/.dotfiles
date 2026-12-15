import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

/** Test only: terminate after native summary persistence, before adapter handlers. */
export default function crashHook(pi: ExtensionAPI) {
  pi.on("session_compact", () => {
    process.kill(process.pid, "SIGKILL");
  });
}
