import React, { Suspense, lazy } from 'react';
import { CircleLoading } from '@/common/loading';

export const lazyLoad = (Comp: any) => {
  return (
    <Suspense fallback={<CircleLoading />}>
      <Comp />
    </Suspense>
  );
};
