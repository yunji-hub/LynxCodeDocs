import { t, useLanguage } from '@/local/i18n';
import React, { useState } from 'react';

type ErrorType = Error | null;

type ErrorBoundaryProps = {
  children?: React.ReactNode;
  fallback?: React.ReactNode;
  FallbackComponent?: React.ComponentType<{ error: ErrorType; resetErrorBoundary: () => void }>;
  fallbackRender?: (props: { error: ErrorType; resetErrorBoundary: () => void }) => React.ReactNode;
  onError?: (error: Error, componentStack: string) => void;
  onReset?: () => void;
  resetKeys?: any[];
  onResetKeysChange?: (prevKeys: any[], currentKeys: any[]) => void;
};

const changedArray = (a: any[] = [], b: any[] = []): boolean => {
  return a.length !== b.length || a.some((item, index) => !Object.is(item, b[index]));
};

const initialState = {
  error: null as ErrorType,
};

const ErrorBoundary: React.FC<ErrorBoundaryProps> = ({
  fallback,
  FallbackComponent,
  fallbackRender,
  ...props
}) => {
    useLanguage();
  const [error, setError] = useState<ErrorType>(initialState.error);
  let updatedWithError = false;

  const reset = () => {
    updatedWithError = false;
    setError(initialState.error);
  };

  const resetErrorBoundary = () => {
    if (props.onReset) {
      props.onReset();
    }
    reset();
  };

  if (error !== null) {
    const fallbackProps = {
      error,
      resetErrorBoundary,
    };

    if (React.isValidElement(fallback)) {
      return fallback as React.ReactElement;
    }
    if (typeof fallbackRender === 'function') {
      return fallbackRender(fallbackProps);
    }
    if (FallbackComponent) {
      const FallbackComp = FallbackComponent as React.ComponentType<{
        error: ErrorType;
        resetErrorBoundary: () => void;
      }>;
      return <FallbackComp {...fallbackProps} />;
    }

    throw new Error(
      'ErrorBoundary component requires passing one of fallback, fallbackRender, FallbackComponent',
    );
  }

  return <>{props.children}</>;
};

type WithErrorBoundaryProps = {
  Component: React.ComponentType<any>;
  errorBoundaryProps: ErrorBoundaryProps;
};

const withErrorBoundary = ({ Component, errorBoundaryProps }: WithErrorBoundaryProps) => {
  const Wrapped: React.FC = (props) => (
    <ErrorBoundary {...errorBoundaryProps}>
      <Component {...props} />
    </ErrorBoundary>
  );

  const name = Component.displayName || Component.name || 'Unknown';
  Wrapped.displayName = `withErrorBoundary(${name})`;

  return Wrapped;
};

const useErrorHandler = (givenError: ErrorType) => {
  const [error, setError] = useState<ErrorType>(null);
  if (givenError) throw givenError;
  if (error) throw error;
  return setError;
};

export { ErrorBoundary, withErrorBoundary, useErrorHandler };
