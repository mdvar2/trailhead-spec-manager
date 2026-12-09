import type { LoaderFunctionArgs } from "react-router";
import { redirect } from "react-router";

// Shopify opens the app at "/". This has nothing of its own: it passes the request on to /app, which authenticates it.
export const loader = ({ request }: LoaderFunctionArgs) => {
  const { searchParams } = new URL(request.url);
  if (!searchParams.get("shop")) {
    throw new Response("Open this app from your Shopify admin.", {
      status: 404,
    });
  }
  throw redirect(`/app?${searchParams}`);
};
