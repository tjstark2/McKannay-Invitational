/** A simple phone bezel for real app screenshots on the landing page. */
export function PhoneFrame({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`relative rounded-[46px] bg-[#0d1512] p-[10px] shadow-phone ring-1 ring-black/10 ${className}`}>
      <div className="relative aspect-[616/1223] overflow-hidden rounded-[37px] bg-[#f7f6f1]">
        {children}
        <span className="pointer-events-none absolute left-1/2 top-2 h-[18px] w-[30%] -translate-x-1/2 rounded-full bg-[#0d1512]" />
      </div>
    </div>
  );
}
