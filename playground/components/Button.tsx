export const Button = ({
  children,
  ...props
}: {
  children: React.ReactNode;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) => {
  return (
    <button
      // A clicked button keeps focus, and space (jump) would then press it
      // again. Mouse clicks don't focus; Tab still does.
      onMouseDown={(e) => e.preventDefault()}
      className="px-2.5 py-1.5 text-xs font-bold text-white transition-colors bg-black/80 rounded-md shadow hover:bg-black"
      {...props}
    >
      {children}
    </button>
  );
};
