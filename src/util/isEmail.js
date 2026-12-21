// do not forget to update the same regex in design/validateDocUpdate
const isEmailRegExp = /^.+@.+$/;

export function isEmail(str) {
  return isEmailRegExp.test(str);
}
