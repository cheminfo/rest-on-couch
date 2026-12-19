import { SET_DB_NAME } from '../actions/database.js';

export default function databaseNameReducer(state, action) {
  state ??= '';
  if (action.type === SET_DB_NAME) {
    return action.payload;
  }
  return state;
}
