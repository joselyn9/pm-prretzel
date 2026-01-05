import ChatClient from "./chat-client";

export function generateStaticParams() {
  return [];
}

export default function ChatPage() {
  return <ChatClient />;
}