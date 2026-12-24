import { PageFrame, type PageProps } from "./PageFrame.js";

/** The page of a settlement: the way to its plan, its facts at the viewed year, then its history. */
export function SettlementPage(props: PageProps) {
  const { entity, planOf, onPlan } = props;
  const above =
    onPlan === undefined || planOf === entity.id ? null : (
      <button type="button" className="quiet plan-link" onClick={() => onPlan(entity.id)}>
        See it up close
      </button>
    );
  return <PageFrame {...props} eventsTitle="History" above={above} />;
}
