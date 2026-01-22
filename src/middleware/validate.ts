import { Request, Response, NextFunction } from 'express';
import { ZodSchema, ZodError } from 'zod';
import { ValidationError } from '../lib/errors';

type ValidationTarget = 'body' | 'query' | 'params';

export const validate = (schema: ZodSchema, target: ValidationTarget = 'body') => {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const dataToValidate = req[target];
      const validatedData = await schema.parseAsync(dataToValidate);
      
      // Replace the target data with validated/transformed data
      req[target] = validatedData;
      
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const formattedErrors: Record<string, string[]> = {};
        
        error.errors.forEach((err) => {
          const path = err.path.join('.');
          if (!formattedErrors[path]) {
            formattedErrors[path] = [];
          }
          formattedErrors[path].push(err.message);
        });

        next(new ValidationError(formattedErrors));
      } else {
        next(error);
      }
    }
  };
};

// Validate multiple targets
export const validateMultiple = (schemas: {
  body?: ZodSchema;
  query?: ZodSchema;
  params?: ZodSchema;
}) => {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const allErrors: Record<string, string[]> = {};

      for (const [target, schema] of Object.entries(schemas)) {
        if (schema) {
          try {
            const validatedData = await schema.parseAsync(req[target as ValidationTarget]);
            req[target as ValidationTarget] = validatedData;
          } catch (error) {
            if (error instanceof ZodError) {
              error.errors.forEach((err) => {
                const path = `${target}.${err.path.join('.')}`;
                if (!allErrors[path]) {
                  allErrors[path] = [];
                }
                allErrors[path].push(err.message);
              });
            }
          }
        }
      }

      if (Object.keys(allErrors).length > 0) {
        throw new ValidationError(allErrors);
      }

      next();
    } catch (error) {
      next(error);
    }
  };
};