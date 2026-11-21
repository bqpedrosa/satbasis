type StateAlertProps = {
  testId: string;
  message: string;
  className: string;
};

export const StateAlert = ({
  testId,
  message,
  className,
}: Readonly<StateAlertProps>) => {
  return (
    <p role="alert" data-testid={testId} className={className}>
      {message}
    </p>
  );
};
