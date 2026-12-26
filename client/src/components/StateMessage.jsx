/**
 * Friendly empty / error screen with an icon, a title and an action button.
 */
export default function StateMessage({
  icon: Icon,
  iconClassName,
  title,
  action,
  children,
}) {
  return (
    <div className="mx-auto grid max-w-lg justify-items-center gap-4 py-20 text-center">
      <span className="grid h-20 w-20 place-items-center rounded-3xl bg-white shadow-[0_10px_24px_-10px_rgb(var(--shadow-rgb)/0.3),0_24px_40px_-18px_rgb(var(--shadow-rgb)/0.3)]">
        <Icon size={40} className={iconClassName} />
      </span>
      <h2 className="text-2xl font-extrabold text-secondary">{title}</h2>
      {children && <p className="text-sm leading-6 text-muted">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
