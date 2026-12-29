import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider } from '../../theme/ThemeProvider';
import {
  Amount,
  BottomSheet,
  Button,
  Card,
  Chip,
  EmptyState,
  Input,
  QuickCaptureSheet,
  TabBar,
  Toast,
  formatInr,
} from '../index';

function renderWithTheme(ui: React.ReactElement) {
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider initialMode="light">{ui}</ThemeProvider>
    </SafeAreaProvider>
  );
}

describe('Neo-brutalist reusable components', () => {
  it('formats INR amounts with Indian grouping', () => {
    expect(formatInr(124500)).toBe('₹1,24,500');
    expect(formatInr(2450.5, true, 'expense')).toBe('−₹2,450.50');
    expect(formatInr(15000, true, 'income')).toBe('+₹15,000');
  });

  it('renders Button and handles press unless disabled', async () => {
    const onPress = jest.fn();
    const { getByText } = await renderWithTheme(
      <>
        <Button label="Save" onPress={onPress} />
        <Button label="Locked" disabled onPress={onPress} />
      </>
    );

    await fireEvent.press(getByText('Save'));
    await fireEvent.press(getByText('Locked'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('renders Card, Input with error, Chip, Amount, and EmptyState', async () => {
    const onChip = jest.fn();
    const onAction = jest.fn();
    const { getByText } = await renderWithTheme(
      <Card tone="yellow">
        <Amount value={200} />
        <Input label="Note" error="Required" />
        <Chip label="Fuel" selected onPress={onChip} />
        <EmptyState
          title="Nothing here"
          description="Add your first expense"
          actionLabel="Add"
          onAction={onAction}
        />
      </Card>
    );

    expect(getByText('₹200')).toBeTruthy();
    expect(getByText('Required')).toBeTruthy();
    await fireEvent.press(getByText('Fuel'));
    await fireEvent.press(getByText('Add'));
    expect(onChip).toHaveBeenCalledTimes(1);
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('renders Toast with Undo and Dismiss actions', async () => {
    const onAction = jest.fn();
    const onDismiss = jest.fn();
    const { getByText, getByLabelText } = await renderWithTheme(
      <Toast
        visible
        message="Deleted expense"
        actionLabel="Undo"
        onAction={onAction}
        onDismiss={onDismiss}
      />
    );

    await fireEvent.press(getByText('Undo'));
    await fireEvent.press(getByLabelText('Dismiss notification'));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('renders TabBar with 4 tabs and + button', async () => {
    const onSelectTab = jest.fn();
    const onPressAdd = jest.fn();
    const { getByTestId } = await renderWithTheme(
      <TabBar activeTab="index" onSelectTab={onSelectTab} onPressAdd={onPressAdd} />
    );

    await fireEvent.press(getByTestId('tab-budget'));
    await fireEvent.press(getByTestId('tab-add-button'));
    expect(onSelectTab).toHaveBeenCalledWith('budget');
    expect(onPressAdd).toHaveBeenCalledTimes(1);
  });

  it('renders BottomSheet and QuickCaptureSheet shortcuts', async () => {
    const onSelectAction = jest.fn();
    const { getByText } = await renderWithTheme(
      <>
        <BottomSheet visible title="Preview" onClose={() => {}}>
          <Button label="Inside" onPress={() => {}} />
        </BottomSheet>
        <QuickCaptureSheet visible onClose={() => {}} onSelectAction={onSelectAction} />
      </>
    );

    await fireEvent.press(getByText('Expense'));
    expect(onSelectAction).toHaveBeenCalledWith('cash', 'Expense');
    expect(getByText('Split')).toBeTruthy();
    expect(getByText('Private')).toBeTruthy();
    expect(getByText('Scan bill')).toBeTruthy();
    expect(getByText('Screenshot')).toBeTruthy();
    expect(getByText('Text entry')).toBeTruthy();
    expect(getByText('Statement')).toBeTruthy();
    expect(getByText('Bank SMS')).toBeTruthy();
  });
});
