import { useEffect, useRef } from "react";
import { observeChatRead } from "./observeChatRead";
import { api } from "../../services/api";

type Props = { channelId: number; messageId?: number };

// The end of the rendered conversation must actually be on screen. This also
// handles a hidden mobile pane, scrollback, and focus returning from the tray.
export function ChatReadMarker({ channelId, messageId }: Props) {
  const marker = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = marker.current;
    if (!element || !messageId) return;
    return observeChatRead(element, async () => {
      await api.post(`/chat/channels/${channelId}/read`, { throughMessageId: messageId });
      window.dispatchEvent(new CustomEvent("techlead-hub:chat-read", { detail: { channelId, messageId } }));
    });
  }, [channelId, messageId]);
  return <div ref={marker} aria-hidden="true" style={{ height: 1 }} />;
}
