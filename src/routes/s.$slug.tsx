import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { MissingShop } from "@/components/shop-page";
import { slugHasPhone } from "@/lib/site";

export const Route = createFileRoute("/s/$slug")({
  beforeLoad: ({ params }) => {
    let slug = params.slug;
    try {
      slug = decodeURIComponent(slug);
    } catch {
      /* keep the raw segment */
    }
    if (slugHasPhone(slug)) throw notFound();
    throw redirect({ to: "/shop/$slug", params: { slug: params.slug }, statusCode: 301 });
  },
  notFoundComponent: MissingShop,
});
