export class StatsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StatsError';
  }
}

export class ValidationError extends StatsError {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

export class InsufficientDataError extends StatsError {
  constructor(message: string) {
    super(message);
    this.name = 'InsufficientDataError';
  }
}

export class NumericalError extends StatsError {
  constructor(message: string) {
    super(message);
    this.name = 'NumericalError';
  }
}
