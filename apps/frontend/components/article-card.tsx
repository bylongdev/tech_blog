/** Displays consecutive pages of verified articles for one category. */
import React, { useEffect, useState } from "react";
import { LinkIcon, SquareArrowOutUpRight } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import Image from "next/image";

type Article = {
  id: string;
  cleanedTitle: string;
  category: string;
  subCategory: string;
  class: string;
  entities: string[];
  products: string[];
  event: string;
  summary: string;
  createdAt: string;
  status: string;
  rawArticle: {
    content: string | null;
    author: string;
    link: string;
    imageUrl: string[];
    publishedAt: string;
    source: {
      name: string;
    };
  };
};

const PAGE_SIZE = 10;

/** Render one independently paginated feed.
 * @param props - Current category, also used as the parent component key.
 * @returns The cards, loading state and pagination controls.
 */
function ArticleCard({ selectedCategory }: { selectedCategory: string }): React.ReactElement {
  const [articles, setArticles] = useState<Article[]>([]);
  const [skip, setSkip] = useState(0);
  const [state, setState] = useState<"loading" | "more" | "end" | "error">("loading");

  useEffect(() => {
    const controller = new AbortController();
    /** Load the next page unless the category has changed.
     * @returns Completion after the request settles.
     */
    async function fetchArticles(): Promise<void> {
      try {
        const response = await fetch(`/api/articles?skip=${skip}`, {
          headers: { Category: selectedCategory },
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Article request failed.");
        const data: { articles: Article[] } = await response.json();
        if (controller.signal.aborted) return;
        setArticles((previous) => {
          const rows = skip === 0 ? data.articles : [...previous, ...data.articles];
          return Array.from(new Map(rows.map((article) => [article.id, article])).values());
        });
        setState(data.articles.length === PAGE_SIZE ? "more" : "end");
      } catch {
        if (!controller.signal.aborted) setState("error");
      }
    }
    void fetchArticles();
    return () => controller.abort();
  }, [selectedCategory, skip]);

  return (
    <div className="flex flex-col gap-4">
      {articles.map((article) => (
        <Card key={article.id} className="">
          <CardContent className="grid min-h-48 grid-cols-6 gap-8">
            <div className="col-span-2 flex items-center justify-center gap-4 rounded-sm border border-zinc-300/20">
              {article.rawArticle.imageUrl?.[0] ? (
                <Image
                  src={
                    article.rawArticle.imageUrl?.[0] ||
                    "/images/placeholder.jpg"
                  }
                  alt={article.cleanedTitle}
                  width={300}
                  height={200}
                  className="aspect-5/3 h-full w-full rounded-sm object-cover object-center"
                />
              ) : null}
            </div>

            <div className="col-span-4 flex flex-col items-center justify-center gap-8">
              <div className="flex flex-col gap-2">
                <h3 className="text-xl font-medium">
                  {article.cleanedTitle}
                </h3>
                <div className="flex items-center gap-4 text-sm text-zinc-400/60">
                  <h4 className="flex items-center gap-1">
                    <span className="inline-flex items-center gap-1">
                      <LinkIcon className="h-3 w-3" />
                    </span>
                    <span>
                      {article.rawArticle.source?.name || "Unknown Source"}
                    </span>
                  </h4>
                  <Label className="">
                    {Math.ceil(
                      (article.rawArticle.content?.split(" ").length ?? 0) / 200,
                    )}{" "}
                    mins read
                  </Label>
                </div>
                <p className="text-muted-foreground indent-4">
                  {article.summary}
                </p>
              </div>

              <div className="grid w-full grid-cols-2 gap-3">
                <div className="flex flex-1 items-start justify-between gap-3 text-sm text-zinc-400/60">
                  <Label className="">
                    {article.rawArticle.author || "Unknown"}
                  </Label>
                </div>

                <div className="flex flex-col items-end gap-4">
                  <Link
                    href={article.rawArticle.link}
                    target="_blank"
                    className="flex justify-end"
                  >
                    <Button variant="outline" size="sm">
                      Read More <SquareArrowOutUpRight />
                    </Button>
                  </Link>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
      {state === "end" && articles.length === 0 && <p>No articles available.</p>}
      {state === "loading" && <p role="status">Loading articles…</p>}
      {state === "error" && <p role="alert">Could not load articles. Refresh to try again.</p>}
      {state === "more" && (
        <Button className="self-center" variant="outline" onClick={() => {
          setState("loading");
          setSkip(skip + PAGE_SIZE);
        }}>
          Load More
        </Button>
      )}
    </div>
  );
}

export default ArticleCard;
