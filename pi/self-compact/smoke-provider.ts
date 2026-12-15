import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { getCurrentSystemPrompt, getCurrentTools } from "@earendil-works/pi-ai";
import fakeProvider from "./upstream/apps/self-compact/tests/harness/fake-provider.ts";

/** Adapt upstream's legacy test provider input to current Pi transcripts. */
export default function smokeProvider(pi: ExtensionAPI) {
  fakeProvider(new Proxy(pi, {
    get(target, key) {
      if (key !== "registerProvider") return Reflect.get(target, key);

      return (name: string, config: any) => {
        const original = config.streamSimple;
        target.registerProvider(name, {
          ...config,
          streamSimple(model: any, context: any, options: any) {
            return original(model, {
              ...context,
              systemPrompt: getCurrentSystemPrompt(context.messages),
              tools: getCurrentTools(context.messages),
              messages: context.messages.filter((message: any) => message.role !== "system"),
            }, options);
          },
        });
      };
    },
  }));
}
