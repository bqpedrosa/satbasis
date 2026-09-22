export type ApiResponseSuccess<T> = {
  success: true;
  data: T;
};

export type ApiResponseError = {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
};

export type ApiResponse<T> = ApiResponseSuccess<T> | ApiResponseError;

export const apiResponseSuccess = <T>(data: T): ApiResponseSuccess<T> => ({
  success: true,
  data,
});

export const apiResponseError = (
  code: string,
  message: string,
  details?: unknown,
): ApiResponseError => ({
  success: false,
  error: { code, message, details },
});
