// Comparte con las pantallas el estado y las acciones del administrador de gastos.
import { createContext, useContext } from 'react';
import { useExpenseStore } from '../hooks/useExpenseStore';

const ExpensesContext = createContext(null);

export function ExpensesProvider({ children }) {
  const expenses = useExpenseStore();

  return (
    <ExpensesContext.Provider value={expenses}>
      {children}
    </ExpensesContext.Provider>
  );
}

export function useExpenses() {
  const context = useContext(ExpensesContext);

  if (!context) {
    throw new Error(
      'useExpenses debe usarse dentro de ExpensesProvider.'
    );
  }

  return context;
}
