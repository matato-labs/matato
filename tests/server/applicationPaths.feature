Feature: Matato data paths
  Scenario Outline: Production and development use separate data directories
    Given an empty home for application data
    When Matato resolves its default data paths in "<environment>"
    Then Matato uses "<directory>" for data and workspace

    Examples:
      | environment | directory          |
      | PROD        | .config/matato     |
      | test        | .config/matato-dev |

  Scenario: A custom directory contains the database and workspace
    Given an empty home for application data
    When Matato resolves its data paths for "custom"
    Then Matato uses "custom" for data and workspace
