import { characterName, houseName, reignsOf, type World } from "@palimpsest/core";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { familyTree, type TreeNode } from "./family.js";
import { useReader } from "./reader.js";
import { linkHandlers } from "./Sentence.js";

interface Props {
  world: World;
  /** The person the tree is drawn around, outlined. */
  focus: number;
  /** Only the members of this house (and the founders of its cadet branches); -1 for anyone. */
  house?: number;
  /** Open every person at first, not only the focus's line and descendants. */
  openAll?: boolean;
  /** The viewed year: people born after it are dimmed. */
  year: number;
  label: string;
}

/** "1204–1261", "born 1480" for someone alive at the present. */
function lifeText(born: number, died: number): string {
  const from = born < 0 ? "before 0" : `${born}`;
  return died < 0 ? `born ${from}` : `${from}–${died}`;
}

/**
 * A person as the tree names them: a ruler by their regnal name and epithet, anyone else by their
 * given name, with their house only where it is not their parent's in the tree (a daughter's
 * children of another house, or the root).
 */
function treeName(world: World, id: number, parentHouse: number): string {
  const h = world.society.history;
  const c = h.characters.get(id)!;
  if (reignsOf(h, id).length > 0) return characterName(world, id);
  const given = world.society.names[c.nameId]?.text ?? characterName(world, id);
  return c.dynasty >= 0 && c.dynasty !== parentHouse
    ? `${given} of ${houseName(world, c.dynasty, "")}`.trim()
    : given;
}

/** The people a reader can reach: the root, then the children of every open person, in order. */
function visibleOf(root: TreeNode, open: ReadonlySet<number>) {
  const order: number[] = [];
  const parent = new Map<number, number>();
  const firstChild = new Map<number, number>();
  const walk = (node: TreeNode) => {
    order.push(node.id);
    if (!open.has(node.id)) return;
    if (node.children[0] !== undefined) firstChild.set(node.id, node.children[0].id);
    for (const child of node.children) {
      parent.set(child.id, node.id);
      walk(child);
    }
  };
  walk(root);
  return { order, parent, firstChild };
}

/**
 * A family tree as nested lists (`role="tree"`, a `treeitem` per person) with SVG connectors drawn
 * in the indent: rulers in bold, the focus outlined. Up and Down move between the people shown,
 * Right opens a person or goes to their first child, Left closes them or goes to their parent,
 * Home and End go to the first and last, and Enter opens the person's page.
 */
export function FamilyTree({ world, focus, house = -1, openAll = false, year, label }: Props) {
  const reader = useReader();
  const onOpen = reader.open;
  const h = world.society.history;
  const data = useMemo(() => familyTree(h, focus, house, openAll), [h, focus, house, openAll]);
  const [open, setOpen] = useState<ReadonlySet<number>>(data.open);
  const [active, setActive] = useState(focus);
  // Focus moves with the keys only after the reader has used them, never on the first draw.
  const moved = useRef(false);
  const items = useRef(new Map<number, HTMLLIElement>());
  const uid = useId();
  const { order, parent, firstChild } = useMemo(() => visibleOf(data.root, open), [data, open]);

  useEffect(() => {
    if (moved.current) items.current.get(active)?.focus();
  }, [active]);

  const toggle = (id: number, to?: boolean) =>
    setOpen((was) => {
      const next = new Set(was);
      if (to ?? !next.has(id)) next.add(id);
      else next.delete(id);
      return next;
    });

  const onKey = (e: KeyboardEvent<HTMLUListElement>) => {
    const at = order.indexOf(active);
    const node = findNode(data.root, active);
    const hasChildren = node !== null && node.children.length > 0;
    let next = active;
    switch (e.key) {
      case "ArrowDown":
        next = order[Math.min(order.length - 1, at + 1)] ?? active;
        break;
      case "ArrowUp":
        next = order[Math.max(0, at - 1)] ?? active;
        break;
      case "ArrowRight":
        if (hasChildren && !open.has(active)) toggle(active, true);
        else next = firstChild.get(active) ?? active;
        break;
      case "ArrowLeft":
        if (hasChildren && open.has(active)) toggle(active, false);
        else next = parent.get(active) ?? active;
        break;
      case "Home":
        next = order[0]!;
        break;
      case "End":
        next = order[order.length - 1]!;
        break;
      case "Enter":
        onOpen({ kind: "character", id: active });
        break;
      default:
        return;
    }
    e.preventDefault();
    moved.current = true;
    setActive(next);
  };

  // A render function, not a component: a component made here would be new on every render and
  // remount the tree, losing the keyboard focus.
  const item = (node: TreeNode, level: number, last: boolean, parentHouse: number): ReactNode => {
    const c = h.characters.get(node.id)!;
    const isOpen = open.has(node.id);
    const kids = node.children.length > 0;
    const ruler = reignsOf(h, node.id).length > 0;
    const id = `${uid}-${node.id}`;
    const row = [
      "tree-row",
      ruler ? "ruler" : "",
      node.id === focus ? "focus" : "",
      c.born > year ? "later" : "",
    ].join(" ");
    return (
      <li
        key={node.id}
        role="treeitem"
        aria-level={level}
        aria-expanded={kids ? isOpen : undefined}
        aria-labelledby={id}
        aria-current={node.id === focus ? "true" : undefined}
        tabIndex={node.id === active ? 0 : -1}
        ref={(el) => {
          if (el === null) items.current.delete(node.id);
          else items.current.set(node.id, el);
        }}
        onFocus={(e) => {
          if (e.target === e.currentTarget) setActive(node.id);
        }}
      >
        {level > 1 && (
          <>
            {!last && (
              <svg className="tree-link tree-stem" aria-hidden="true">
                <line x1="40%" y1="0" x2="40%" y2="100%" />
              </svg>
            )}
            <svg className="tree-link tree-elbow" aria-hidden="true">
              <line x1="40%" y1="0" x2="40%" y2="50%" />
              <line x1="40%" y1="50%" x2="100%" y2="50%" />
            </svg>
          </>
        )}
        <div className={row}>
          <span
            className="tree-toggle"
            aria-hidden="true"
            onClick={kids ? () => toggle(node.id) : undefined}
          >
            {kids ? (isOpen ? "▾" : "▸") : ""}
          </span>
          <span id={id}>
            <a
              className="page-link tree-name"
              href={`#character-${node.id}`}
              tabIndex={-1}
              {...linkHandlers(reader, { kind: "character", id: node.id })}
            >
              {treeName(world, node.id, parentHouse)}
            </a>{" "}
            <span className="tree-years">{lifeText(c.born, c.died)}</span>
          </span>
        </div>
        {kids && isOpen && (
          <ul role="group">
            {node.children.map((child, i) =>
              item(child, level + 1, i === node.children.length - 1, c.dynasty),
            )}
          </ul>
        )}
      </li>
    );
  };

  return (
    <ul role="tree" aria-label={label} className="family-tree" onKeyDown={onKey}>
      {item(data.root, 1, true, -2)}
    </ul>
  );
}

function findNode(node: TreeNode, id: number): TreeNode | null {
  if (node.id === id) return node;
  for (const child of node.children) {
    const found = findNode(child, id);
    if (found !== null) return found;
  }
  return null;
}
