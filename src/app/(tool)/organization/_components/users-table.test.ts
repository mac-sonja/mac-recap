import { describe, expect, it } from "vitest";
import type { ListedUser } from "@/modules/access";
import { filterUsers } from "./users-table";

const user = (over: Partial<ListedUser>): ListedUser => ({ ...({} as ListedUser), displayName: "", email: "", jobTitle: null, role: "viewer", ...over }) as ListedUser;

describe("the Organizzazione search", () => {
  const users = [
    user({ id: "1", displayName: "Niccolò Rossi", email: "nr@mac.it", jobTitle: "Copywriter" }),
    user({ id: "2", displayName: "Anna Bianchi", email: "anna@mac.it", jobTitle: null }),
  ];

  it("keeps everyone for an empty search", () => {
    expect(filterUsers(users, "  ")).toHaveLength(2);
  });

  it("finds by name without accents or case, by email and by Ruolo", () => {
    expect(filterUsers(users, "niccolo").map((u) => u.id)).toEqual(["1"]);
    expect(filterUsers(users, "ANNA@").map((u) => u.id)).toEqual(["2"]);
    expect(filterUsers(users, "copy").map((u) => u.id)).toEqual(["1"]);
  });
});
