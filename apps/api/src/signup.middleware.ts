import {ForbiddenException} from '@nestjs/common';

export function signupDisabled(): never {
  throw new ForbiddenException('Sign-ups are closed.');
}
