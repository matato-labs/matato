@behavior @backend
Feature: Overlap

  Scenario: Cron skips an active non-overlapping job and starts independent runs after overlap is enabled
    When a second cron event arrives during a held run
    Then cron skips an active non-overlapping job and starts independent runs after overlap is enabled
