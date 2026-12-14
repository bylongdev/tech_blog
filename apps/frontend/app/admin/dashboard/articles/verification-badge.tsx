/** Shared read-only publication label for management screens. */
import type { ArticleVerificationDto } from "@techblog/shared";
import { Badge } from "@/components/ui/badge";

/** Render explicit text independently of processing status.
 * @param props - Verification state returned by the management API.
 * @returns The publication label.
 */
export function VerificationBadge({ isVerified }: ArticleVerificationDto): React.ReactElement {
	return (
		<Badge variant={isVerified ? "default" : "outline"}>
			{isVerified ? "Verified" : "Unverified"}
		</Badge>
	);
}
