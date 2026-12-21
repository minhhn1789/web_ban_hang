export function NotFound({ admin = false }: { admin?: boolean }) {
  return <main className="grid min-h-svh place-items-center bg-[#FAF7F0] px-5 py-10 text-[#302B26]">
    <section aria-labelledby="not-found-title" className="grid w-full max-w-4xl items-center gap-8 rounded-[2rem] border border-[#EDE4D8] bg-white/85 p-6 shadow-[0_24px_70px_-44px_rgba(48,43,38,.38)] sm:p-10 md:grid-cols-[.9fr_1.1fr] md:gap-12 md:p-14">
      <div className="mx-auto w-full max-w-[19rem] rounded-[1.75rem] bg-[#FAF7F0] p-5 sm:p-7">
        <svg role="img" aria-label="Minh họa cành hoa trang trí" className="h-auto w-full text-[#718773]" viewBox="0 0 320 320" fill="none" xmlns="http://www.w3.org/2000/svg">
          <circle cx="160" cy="160" r="147" fill="#EDE4D8" />
          <path d="M160 252V120M160 177c-34-22-49-53-45-91M160 204c32-15 50-42 54-78M160 147c18-22 24-44 20-67" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
          <path d="M116 102c-27-4-45 5-54 26 27 8 47 1 54-26Zm43 53c-25 10-38 26-39 48 27-1 43-16 39-48Zm54-30c25-10 43-8 57 8-20 17-41 16-57-8Zm-33-45c10-23 25-34 47-31-1 27-15 42-47 31Z" fill="#B9C8B8" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
          <g fill="#E8C5C5" stroke="#8B6862" strokeWidth="2.5">
            <path d="M108 70c0-13 19-17 25-5 6-12 25-8 25 5 0 10-25 27-25 27s-25-17-25-27Z" />
            <path d="M204 64c0-11 16-14 21-4 5-10 21-7 21 4 0 9-21 23-21 23s-21-14-21-23Z" />
            <path d="M183 130c0-10 15-13 20-4 5-9 20-6 20 4 0 8-20 21-20 21s-20-13-20-21Z" />
          </g>
          <circle cx="133" cy="70" r="5" fill="#C89A71" />
          <circle cx="225" cy="64" r="4" fill="#C89A71" />
          <circle cx="203" cy="130" r="4" fill="#C89A71" />
          <path d="M107 253h106l-13 40h-80l-13-40Z" fill="#D6BFA9" stroke="#718773" strokeWidth="3" strokeLinejoin="round" />
          <path d="M119 262h82" stroke="#718773" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </div>
      <div className="mx-auto w-full max-w-lg text-center md:text-left">
        <p className="text-xs font-semibold uppercase tracking-[.22em] text-[#8C4F55]">404 · Nhà Hoa</p>
        <h1 id="not-found-title" className="section-title my-4 text-4xl leading-tight sm:text-5xl">Không tìm thấy trang</h1>
        <p className="text-base leading-7 text-[#5F5A53]">
          {admin
            ? "Lối dẫn quản trị này không còn ở đây. Bạn có thể quay về tổng quan hoặc mở lại cửa đăng nhập."
            : "Lối dẫn này chưa có trong cửa hàng. Hãy trở về xem những mẫu hoa đang được chăm chút."}
        </p>
        <div className="mt-7 flex flex-col gap-3 sm:flex-row md:flex-col lg:flex-row">
          <a href={admin ? "/admin" : "/products"} className="inline-flex min-h-12 items-center justify-center rounded-full bg-[#344B3C] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#293B30] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[#344B3C]">
            {admin ? "Về tổng quan quản trị" : "Về cửa hàng hoa"}
          </a>
          <a href={admin ? "/admin/login" : "/"} className="inline-flex min-h-12 items-center justify-center rounded-full border border-[#CFC4B6] px-6 py-3 text-sm font-semibold text-[#344B3C] transition hover:bg-[#FAF7F0] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[#344B3C]">
            {admin ? "Đăng nhập quản trị" : "Về trang chủ"}
          </a>
        </div>
      </div>
    </section>
  </main>;
}
