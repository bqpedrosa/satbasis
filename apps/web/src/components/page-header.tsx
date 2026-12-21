type PageHeaderProps = {
  title: string;
  description?: string;
};

export const PageHeader = ({
  title,
  description,
}: Readonly<PageHeaderProps>) => {
  return (
    <header className="sticky top-0 z-30 -mx-4 -mt-4 flex flex-col gap-1 bg-background px-4 py-4 md:-mx-6 md:-mt-6 md:px-6 md:py-6">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      {description ? (
        <p className="text-sm text-muted-foreground">{description}</p>
      ) : null}
    </header>
  );
};
