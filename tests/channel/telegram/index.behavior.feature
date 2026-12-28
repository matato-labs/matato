@behavior @channel
Feature: Telegram

  Scenario: Telegram messages stream to the UI, reply once, and resume without replay after restart
    When an incoming Telegram conversation resumes after restart
    Then Telegram messages stream to the UI, reply once, and resume without replay after restart

  Scenario Outline: the Telegram keyring becomes unavailable while <case>
    When the Telegram keyring becomes unavailable while "<case>"
    Then Telegram resumes without losing the connection

    Examples:
      | case       |
      | running    |
      | restarting |

  Scenario: Telegram disconnects when the saved token is missing from the keyring
    When a Telegram token disappears from the keyring
    Then Telegram disconnects when the saved token is missing from the keyring

  Scenario: Telegram ignores unauthorized, malformed, edited, and attachment-only messages but admits caption text
    When Telegram polls a batch of unsupported and captioned updates
    Then Telegram ignores unauthorized, malformed, edited, and attachment-only messages but admits caption text

  Scenario: Telegram forum replies preserve the topic and mark the audience as shared
    When a bot replies in a Telegram forum topic
    Then Telegram forum replies preserve the topic and mark the audience as shared

  Scenario: Telegram controls acknowledge callbacks without Pi and stop an active turn without deleting history
    When a user controls an active turn from Telegram
    Then Telegram controls acknowledge callbacks without Pi and stop an active turn without deleting history
