export class NumericError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NumericError';
  }
}

export class ShapeError extends NumericError {
  constructor(
    message: string,
    public readonly shapes?: readonly (readonly number[])[]
  ) {
    super(message);
    this.name = 'ShapeError';
  }
}

export class DTypeError extends NumericError {
  constructor(
    message: string,
    public readonly dtypes?: readonly string[]
  ) {
    super(message);
    this.name = 'DTypeError';
  }
}

export class BroadcastingError extends NumericError {
  constructor(
    message: string,
    public readonly shapes?: readonly (readonly number[])[]
  ) {
    super(message);
    this.name = 'BroadcastingError';
  }
}

export class MemoryLimitError extends NumericError {
  constructor(message: string) {
    super(message);
    this.name = 'MemoryLimitError';
  }
}
