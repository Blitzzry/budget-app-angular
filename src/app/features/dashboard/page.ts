import { Component } from '@angular/core';
import { BudgetService } from '../../core/services/budget.service';
import { TotalBalance } from '../../shared/components/molecules/total-balance/total-balance';
import { CategoryCard } from '../../shared/components/organisms/category-card/category-card';
import { PresetCard } from '../../shared/components/molecules/preset-card/preset-card';
import { Topbar } from '../../shared/components/molecules/topbar/topbar';
import { CreateDistributeCat } from '../../shared/components/molecules/create-distribute-cat/create-distribute-cat';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-page',
  imports: [TotalBalance,
    CategoryCard,
    PresetCard,
    CreateDistributeCat,
    Topbar
  ],
  templateUrl: './page.html',
  styleUrl: './page.css',
})
export class Page {
  constructor(public budgetService: BudgetService, private router: Router, public authService: AuthService) {
  }

  goToSignUp() {
    this.router.navigate(["/signUp"])
  }
  goToLogin() {
    this.router.navigate(["/logIn"])
  }
  async signOutAction() {
    await this.authService.signOut()
  }
}