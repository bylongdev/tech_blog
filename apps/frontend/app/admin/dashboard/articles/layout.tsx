/** Restrict candidate management screens to administrators. */
import { requireAuth } from "@/lib/auth";
import { redirect } from "next/navigation";

/** Check management access before displaying either article view.
 * @param props - Nested list or candidate details.
 * @returns The authorized view or a redirect to the public feed.
 */
export default async function ArticlesLayout({
	children,
}: {
	children: React.ReactNode;
}): Promise<React.ReactNode> {
	if (!(await requireAuth())) redirect("/");
	return children;
}
