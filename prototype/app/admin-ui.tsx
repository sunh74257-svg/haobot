"use client";

/* eslint-disable @typescript-eslint/no-explicit-any */

export function Pagination({
  total,
  page = 1,
  pageSize = 10,
  onPageChange = () => {},
  onPageSizeChange = () => {},
}: any) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const pages = Array.from({ length: totalPages }, (_, index) => index + 1);

  return (
    <div className="pagination">
      <span>共 {total} 条</span>
      <button
        type="button"
        aria-label="上一页"
        disabled={safePage <= 1}
        onClick={() => onPageChange(safePage - 1)}
      >
        ‹
      </button>
      {pages.map((item) => (
        <button
          type="button"
          key={item}
          aria-label={`第 ${item} 页`}
          aria-current={item === safePage ? "page" : undefined}
          className={item === safePage ? "active" : ""}
          onClick={() => onPageChange(item)}
        >
          {item}
        </button>
      ))}
      <button
        type="button"
        aria-label="下一页"
        disabled={safePage >= totalPages}
        onClick={() => onPageChange(safePage + 1)}
      >
        ›
      </button>
      <select
        aria-label="每页条数"
        value={pageSize}
        onChange={(event) => onPageSizeChange(Number(event.target.value))}
      >
        <option value={10}>10条/页</option>
        <option value={20}>20条/页</option>
      </select>
    </div>
  );
}
