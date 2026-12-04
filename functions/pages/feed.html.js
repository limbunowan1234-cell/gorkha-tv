// UKAALI's scrollable feed was retired in favour of the full-screen swipe
// view; old links and bookmarks land there instead.
export function onRequest(context) {
  return Response.redirect(new URL('/shorts', context.request.url).toString(), 301);
}
