type PageHeaderProps = {
  title: string;
  description?: string;
};

export const PageHeader = ({
  title,
  description,
}: Readonly<PageHeaderProps>) => {
  return (
    <header className="sticky top-12 z-30 flex flex-col gap-1 border-b bg-background md:top-0">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      {description ? (
        <p className="text-sm text-muted-foreground">{description}</p>
      ) : null}
    </header>
  );
};
