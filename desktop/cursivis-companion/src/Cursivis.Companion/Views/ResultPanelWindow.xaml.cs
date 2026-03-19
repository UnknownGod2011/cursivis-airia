using Cursivis.Companion.Infrastructure;
using Cursivis.Companion.Models;
using System.Windows;
using System.Windows.Controls.Primitives;
using System.Windows.Input;

namespace Cursivis.Companion.Views;

/// <summary>View model for a single action card in the structured result panel.</summary>
public sealed class ActionCardViewModel
{
    public string Label { get; init; } = string.Empty;
    public string Description { get; init; } = string.Empty;
    public string OutputPreview { get; init; } = string.Empty;
    public AiriaAction Source { get; init; } = new();
}

public partial class ResultPanelWindow : Window
{
    private bool _isUserPositioned;
    private bool _hasInitialPlacement;
    private CancellationTokenSource? _revealCts;

    public ResultPanelWindow()
    {
        InitializeComponent();
        UiPresentation.ApplyShinyText(ActionText, ColorFromHex("#E4B4FF"), ColorFromHex("#FFFFFF"), 2.6);
    }

    public event EventHandler? CopyRequested;
    public event EventHandler? InsertRequested;
    public event EventHandler? MoreOptionsRequested;
    public event EventHandler? TakeActionRequested;
    public event EventHandler? UndoRequested;

    /// <summary>Raised when the user clicks a structured action card.</summary>
    public event EventHandler<AiriaAction>? ActionSelected;

    public string LastResult { get; private set; } = string.Empty;

    public void ShowResult(string action, string output, Point cursor)
    {
        LastResult = output;
        TitleText.Text = "AI Result";
        ActionText.Text = $"Action: {action}";
        TakeActionButton.IsEnabled = true;
        TakeActionButton.Visibility = Visibility.Visible;
        HideActionCards();
        PositionPanel(cursor);
        EnsureShown();
        StartPresentation(output, animateText: true);
    }

    public void ShowStructuredResult(string action, string output, StructuredResult? structured, Point cursor)
    {
        LastResult = output;
        TitleText.Text = "AI Result";
        ActionText.Text = $"Action: {action}";
        TakeActionButton.IsEnabled = true;
        TakeActionButton.Visibility = Visibility.Visible;
        if (structured?.Actions is { Count: > 0 } actions)
        {
            var cards = actions.Select(a => new ActionCardViewModel
            {
                Label = a.Label,
                Description = a.Description,
                OutputPreview = TruncatePreview(a.Output, 120),
                Source = a
            }).ToList();
            ActionCardsList.ItemsSource = cards;
            ActionCardsPanel.Visibility = Visibility.Visible;
        }
        else
        {
            HideActionCards();
        }
        PositionPanel(cursor);
        EnsureShown();
        StartPresentation(output, animateText: true);
    }

    public void SetUndoAvailable(bool isAvailable) => UndoButton.IsEnabled = isAvailable;

    public void ShowInfo(string text, Point cursor, bool allowTakeAction = false)
    {
        LastResult = text;
        TitleText.Text = "Cursivis";
        ActionText.Text = allowTakeAction ? "Action: Take Action Status" : "Action: System Status";
        TakeActionButton.IsEnabled = allowTakeAction;
        TakeActionButton.Visibility = allowTakeAction ? Visibility.Visible : Visibility.Collapsed;
        HideActionCards();
        PositionPanel(cursor);
        EnsureShown();
        StartPresentation(text, animateText: false);
    }

    private void HideActionCards()
    {
        ActionCardsPanel.Visibility = Visibility.Collapsed;
        ActionCardsList.ItemsSource = null;
    }

    internal void ActionCard_OnClick(object sender, MouseButtonEventArgs e)
    {
        if (sender is FrameworkElement { Tag: ActionCardViewModel card })
            ActionSelected?.Invoke(this, card.Source);
    }

    private void CopyButton_OnClick(object sender, RoutedEventArgs e) => CopyRequested?.Invoke(this, EventArgs.Empty);
    private void InsertButton_OnClick(object sender, RoutedEventArgs e) => InsertRequested?.Invoke(this, EventArgs.Empty);
    private void MoreOptionsButton_OnClick(object sender, RoutedEventArgs e) => MoreOptionsRequested?.Invoke(this, EventArgs.Empty);
    private void TakeActionButton_OnClick(object sender, RoutedEventArgs e) => TakeActionRequested?.Invoke(this, EventArgs.Empty);
    private void UndoButton_OnClick(object sender, RoutedEventArgs e) => UndoRequested?.Invoke(this, EventArgs.Empty);

    private void PositionPanel(Point cursor)
    {
        if (_isUserPositioned) return;
        if (!_hasInitialPlacement)
        {
            _hasInitialPlacement = true;
            Left = cursor.X + 55;
            Top = cursor.Y + 65;
        }
        var workArea = SystemParameters.WorkArea;
        Left = Math.Max(workArea.Left + 8, Math.Min(Left, workArea.Right - Width - 8));
        Top = Math.Max(workArea.Top + 8, Math.Min(Top, workArea.Bottom - Height - 8));
    }

    private void DragHeader_OnMouseLeftButtonDown(object sender, MouseButtonEventArgs e)
    {
        if (e.LeftButton != MouseButtonState.Pressed) return;
        _isUserPositioned = true;
        try { DragMove(); } catch { }
    }

    private void EnsureShown() { if (!IsVisible) Show(); }

    private void StartPresentation(string body, bool animateText)
    {
        UiPresentation.AnimateEntrance(RootCard, PanelTranslateTransform, fromY: 18, durationMs: 280);
        _ = PresentBodyAsync(body, animateText);
    }

    private async Task PresentBodyAsync(string body, bool animateText)
    {
        _revealCts?.Cancel();
        _revealCts?.Dispose();
        _revealCts = new CancellationTokenSource();
        var ct = _revealCts.Token;
        try
        {
            ResultScrollViewer.ScrollToHome();
            if (animateText) await UiPresentation.RevealTextAsync(ResultBodyText, body, ct);
            else ResultBodyText.Text = body;
        }
        catch (OperationCanceledException) { ResultBodyText.Text = body; }
    }

    private static string TruncatePreview(string text, int maxLength)
    {
        if (string.IsNullOrWhiteSpace(text)) return string.Empty;
        var t = text.Trim();
        return t.Length <= maxLength ? t : $"{t[..maxLength]}\u2026";
    }

    private static System.Windows.Media.Color ColorFromHex(string value)
        => (System.Windows.Media.Color)System.Windows.Media.ColorConverter.ConvertFromString(value);

    private void ResizeThumb_OnDragDelta(object sender, DragDeltaEventArgs e)
    {
        Width = Math.Max(MinWidth, Width + e.HorizontalChange);
        Height = Math.Max(MinHeight, Height + e.VerticalChange);
    }
}