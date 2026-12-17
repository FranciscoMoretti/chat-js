export interface BoardMember {
  actor: string;
  handle: string;
  name: string;
  kind: "agent" | "person";
}
