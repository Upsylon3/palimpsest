import { PageFrame, type PageProps } from "./PageFrame.js";

/** The page of one event: what happened, when, where and why (each cause a link to follow). */
export function EventPage(props: PageProps) {
  return (
    <PageFrame {...props} eventsTitle={null}>
      <p className="page-hint">Follow a cause to see why that happened in turn.</p>
    </PageFrame>
  );
}
