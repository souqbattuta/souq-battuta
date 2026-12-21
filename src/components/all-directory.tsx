import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CATEGORIES, SELLER_CATEGORY_IDS, type Shop } from "@/lib/data";
import { directoryGroups, type DirectoryRank } from "@/lib/all-directory";
import { displayOpen } from "@/lib/session";
import { PlanBadge } from "@/components/plan-stamp";
import { OptImg } from "@/components/opt-img";

export function AllDirectory({ catalog, ar, rank }: { catalog: Shop[]; ar: boolean; rank: DirectoryRank }) {
  const groups = useMemo(() => directoryGroups(catalog, rank), [catalog, rank]);
  return (
    <div className="aisle-dir">
      {groups.map((group, index) => {
        const cat = CATEGORIES.find((item) => item.id === group.id);
        if (!cat || !SELLER_CATEGORY_IDS.includes(group.id)) return null;
        const name = ar ? cat.ar : cat.en;
        const other = ar ? cat.en : cat.ar;
        return (
          <div key={group.id}>
            {group.id === "pets" && <AnimalNote />}
            <DirectoryGroup
              index={index}
              id={group.id}
              icon={cat.icon}
              name={name}
              other={other}
              ar={ar}
              count={group.count}
              rows={group.rows}
              more={group.more}
            />
          </div>
        );
      })}
    </div>
  );
}

function AnimalNote() {
  return (
    <p className="aisle-note">
      <span lang="en">Animal sales are prohibited. Adopt, don't shop.</span>
      {" · "}
      <span lang="ar" dir="rtl">بيع الحيوانات غير مسموح. التبني أولاً.</span>
      {" · "}
      <Link to="/rules" className="font-semibold underline">Read rules</Link>
    </p>
  );
}

function DirectoryGroup({
  index,
  id,
  icon,
  name,
  other,
  ar,
  count,
  rows,
  more,
}: {
  index: number;
  id: (typeof SELLER_CATEGORY_IDS)[number];
  icon: string;
  name: string;
  other: string;
  ar: boolean;
  count: number;
  rows: Shop[];
  more: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  const [near, setNear] = useState(index < 2);
  useEffect(() => {
    if (near) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const watch = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin: "720px 0px" },
    );
    watch.observe(el);
    return () => watch.disconnect();
  }, [near]);
  return (
    <section ref={ref} className="aisle-group" aria-labelledby={`aisle-${id}`} style={near ? undefined : { minHeight: "8rem" }}>
      <header className="aisle-head">
        <OptImg src={icon} alt="" className="aisle-icon" width={56} height={56} />
        <span className="aisle-title">
          <b id={`aisle-${id}`} className={ar ? "font-arabic" : undefined} lang={ar ? "ar" : "en"}>{name}</b>
          <small className={ar ? undefined : "font-arabic"} lang={ar ? "en" : "ar"}>{other}</small>
        </span>
        <span className="aisle-count">{count}</span>
      </header>
      {count === 0 ? (
        <p className="home-note">{ar ? "ما في دكاكين بهالقسم بعد." : "No shops in this category yet."}</p>
      ) : near ? (
        <>
          <ul className="aisle-list">
            {rows.map((shop) => (
              <li key={shop.slug}>
                <ShopRow shop={shop} ar={ar} />
              </li>
            ))}
          </ul>
          {more && (
            <Link to="/category/$id" params={{ id }} className="aisle-more">
              {ar ? `عرض الكل (${count})` : `See all (${count})`}
            </Link>
          )}
        </>
      ) : null}
    </section>
  );
}

function ShopRow({ shop, ar }: { shop: Shop; ar: boolean }) {
  const open = displayOpen(shop);
  const name = ar ? shop.nameAr || shop.name : shop.name;
  const area = ar ? shop.areaAr || shop.area : shop.area;
  return (
    <Link to="/shop/$slug" params={{ slug: shop.slug }} className="aisle-row">
      <OptImg src={shop.avatar || "/brand/avatars/seller-duck.jpg?v=2"} alt="" width={50} height={50} />
      <span className="aisle-copy">
        <b dir="auto">{name}</b>
        <span className="aisle-sub">
          {area ? <span className="aisle-area" dir="auto">{area}</span> : null}
          {open != null && (
            <span className={open ? "aisle-open is-open" : "aisle-open is-closed"}>
              {open ? (ar ? "● مفتوح" : "● OPEN") : ar ? "● مغلق" : "● CLOSED"}
            </span>
          )}
        </span>
      </span>
      <PlanBadge plan={shop.plan} />
    </Link>
  );
}
