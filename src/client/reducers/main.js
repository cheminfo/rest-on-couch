import { ROC_ONLINE } from '../actions/main';

const initialState = {
  rocOnline: null,
};

export default function mainReducer(state, action) {
  state ??= initialState;
  switch (action.type) {
    case ROC_ONLINE:
      return { ...state, rocOnline: action.payload };
    default:
      return state;
  }
}
